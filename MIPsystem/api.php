<?php
declare(strict_types=1);
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
ini_set('session.use_strict_mode', '1');
ini_set('session.use_only_cookies', '1');

if (session_status() !== PHP_SESSION_ACTIVE) {
    session_set_cookie_params([
        'httponly' => true,
        'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'samesite' => 'Lax',
        'path' => '/'
    ]);
    session_start();
}

require_once __DIR__ . '/conexao.php';

function out(mixed $data, int $status = 200): never {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function fail(string $message, int $status = 400): never {
    out(['erro' => $message], $status);
}

function field(string $key): string {
    return trim((string)($_POST[$key] ?? ''));
}

function required(string $key, int $max = 255): string {
    $v = field($key);
    if ($v === '' || mb_strlen($v) > $max) fail("Campo inválido: $key");
    return $v;
}

function integer(string $key, array $source = null): int {
    $src = $source ?? $_POST;
    $v = filter_var($src[$key] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if ($v === false) fail("Identificador inválido: $key");
    return $v;
}

function enumValue(string $key, array $values): string {
    $v = field($key);
    if (!in_array($v, $values, true)) fail("Valor inválido: $key");
    return $v;
}

function logged(): array {
    if (empty($_SESSION['id']) || empty($_SESSION['tipo'])) {
        fail('Faça login para continuar.', 401);
    }
    return ['id' => (int)$_SESSION['id'], 'tipo' => $_SESSION['tipo']];
}

function producer(): int {
    $u = logged();
    if ($u['tipo'] !== 'produtor') fail('Ação disponível somente para produtores.', 403);
    return $u['id'];
}

function csrf(): void {
    if (!hash_equals((string)($_SESSION['csrf'] ?? ''), field('csrf'))) {
        fail('Sessão inválida. Recarregue a página.', 403);
    }
}

function existsOwned(PDO $pdo, string $table, string $pk, int $id, int $owner): void {
    $s = $pdo->prepare("SELECT 1 FROM $table WHERE $pk = ? AND id_fazendeiro = ?");
    $s->execute([$id, $owner]);
    if (!$s->fetchColumn()) fail('Registro não encontrado ou sem permissão.', 404);
}

function ownPlan(PDO $pdo, int $id, array $user): array {
    $col = $user['tipo'] === 'produtor' ? 'id_fazendeiro' : 'id_agronomo';
    $s = $pdo->prepare("SELECT * FROM plano WHERE id_plano = ? AND $col = ?");
    $s->execute([$id, $user['id']]);
    $r = $s->fetch();
    if (!$r) fail('Plano não encontrado ou sem permissão.', 404);
    return $r;
}

function ownVisit(PDO $pdo, int $id, array $user): array {
    $col = $user['tipo'] === 'produtor' ? 'p.id_fazendeiro' : 'p.id_agronomo';
    $s = $pdo->prepare("SELECT v.* FROM visita_manejo v JOIN plano p ON p.id_plano = v.id_plano WHERE v.id_visita = ? AND $col = ?");
    $s->execute([$id, $user['id']]);
    $r = $s->fetch();
    if (!$r) fail('Visita não encontrada ou sem permissão.', 404);
    return $r;
}

function ownOccurrence(PDO $pdo, int $id, array $user): array {
    $col = $user['tipo'] === 'produtor' ? 'p.id_fazendeiro' : 'p.id_agronomo';
    $s = $pdo->prepare("SELECT o.* FROM ocorrencia o JOIN plano p ON p.id_plano = o.id_plano WHERE o.id_ocorrencia = ? AND $col = ?");
    $s->execute([$id, $user['id']]);
    $r = $s->fetch();
    if (!$r) fail('Ocorrência não encontrada ou sem permissão.', 404);
    return $r;
}

function dateValue(string $key): string {
    $v = required($key, 19);
    $d = DateTimeImmutable::createFromFormat('!Y-m-d', $v);
    if (!$d || $d->format('Y-m-d') !== $v) fail('Data inválida.');
    return $v;
}

function money(string $key, bool $positive = false): string {
    $v = field($key);
    if (!is_numeric($v) || !is_finite((float)$v) || ($positive ? (float)$v <= 0 : (float)$v < 0)) {
        fail("Valor inválido: $key");
    }
    return number_format((float)$v, 2, '.', '');
}

function selectAll(PDO $pdo, string $sql, array $params = []): array {
    $s = $pdo->prepare($sql);
    $s->execute($params);
    return $s->fetchAll();
}

function mutation(PDO $pdo, string $sql, array $params): int {
    $s = $pdo->prepare($sql);
    $s->execute($params);
    return $s->rowCount();
}

try {
    $action = (string)($_GET['acao'] ?? $_POST['acao'] ?? '');
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

    if ($action === 'token' && $method === 'GET') {
        if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(32));
        out(['csrf' => $_SESSION['csrf']]);
    }

    if ($action === 'sessao') {
        if (empty($_SESSION['id'])) out(['autenticado' => false]);
        out([
            'autenticado' => true,
            'usuario' => [
                'id' => (int)$_SESSION['id'],
                'nome' => $_SESSION['nome'],
                'email' => $_SESSION['email'],
                'tipo' => $_SESSION['tipo']
            ],
            'csrf' => $_SESSION['csrf']
        ]);
    }

    if ($action === 'agronomos' && $method === 'GET') {
        out(selectAll($pdo, "SELECT id_agronomo AS id, nome_completo AS nome, uf AS estado, crea, especialidade, descricao_perfil AS descricao FROM engenheiro_agronomo WHERE status = 'ATIVO' ORDER BY nome_completo"));
    }

    if ($action === 'cadastro') {
        if ($method !== 'POST') fail('Método não permitido.', 405);
        csrf();
        $tipo = enumValue('tipo', ['produtor', 'agronomo']);
        $nome = required('nome', 150);
        $email = required('email', 150);
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fail('E-mail inválido.');
        $cpf = required('cpf', 14);
        if (!preg_match('/^\d{3}\.\d{3}\.\d{3}-\d{2}$/', $cpf)) fail('CPF deve estar no formato 000.000.000-00.');
        $senha = required('senha', 255);
        if (strlen($senha) < 8) fail('A senha deve ter pelo menos 8 caracteres.');
        $tel = field('telefone');
        if (strlen($tel) > 20) fail('Telefone inválido.');
        $hash = password_hash($senha, PASSWORD_DEFAULT);

        if ($tipo === 'produtor') {
            mutation($pdo, 'INSERT INTO fazendeiro (nome_completo, cpf, email, telefone, senha) VALUES (?, ?, ?, ?, ?)', [$nome, $cpf, $email, $tel ?: null, $hash]);
        } else {
            $crea = required('crea', 30);
            $esp = required('especialidade', 150);
            $uf = strtoupper(field('uf') ?: 'SP');
            if (!preg_match('/^[A-Z]{2}$/', $uf)) fail('UF inválida.');
            mutation($pdo, 'INSERT INTO engenheiro_agronomo (nome_completo, cpf, crea, email, telefone, uf, especialidade, senha) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [$nome, $cpf, $crea, $email, $tel ?: null, $uf, $esp, $hash]);
        }
        out(['sucesso' => true, 'mensagem' => 'Conta cadastrada. Faça login.']);
    }

    if ($action === 'login') {
        if ($method !== 'POST') fail('Método não permitido.', 405);
        csrf();
        $tipo = enumValue('tipo', ['produtor', 'agronomo']);
        $email = required('email', 150);
        $senha = field('senha');
        $table = $tipo === 'produtor' ? 'fazendeiro' : 'engenheiro_agronomo';
        $pk = $tipo === 'produtor' ? 'id_fazendeiro' : 'id_agronomo';

        $s = $pdo->prepare("SELECT $pk AS id, nome_completo, email, senha, status FROM $table WHERE email = ?");
        $s->execute([$email]);
        $r = $s->fetch();
        if (!$r || $r['status'] !== 'ATIVO' || !password_verify($senha, $r['senha'])) {
            fail('E-mail ou senha incorretos.', 401);
        }

        session_regenerate_id(true);
        $_SESSION['id'] = (int)$r['id'];
        $_SESSION['tipo'] = $tipo;
        $_SESSION['nome'] = $r['nome_completo'];
        $_SESSION['email'] = $r['email'];
        $_SESSION['csrf'] = bin2hex(random_bytes(32));

        out([
            'sucesso' => true,
            'usuario' => [
                'id' => (int)$r['id'],
                'nome' => $r['nome_completo'],
                'email' => $r['email'],
                'tipo' => $tipo
            ],
            'csrf' => $_SESSION['csrf']
        ]);
    }

    if ($action === 'logout') {
        if ($method !== 'POST') fail('Método não permitido.', 405);
        csrf();
        $_SESSION = [];
        session_destroy();
        out(['sucesso' => true]);
    }

    // Rotas autenticadas
    $u = logged();

    // =========================================================================
    // RELATÓRIOS (VIEWS BD II)
    // =========================================================================
    if ($action === 'relatorios' && $method === 'GET') {
        if ($u['tipo'] === 'produtor') {
            out(selectAll($pdo, 'SELECT * FROM vw_relatorio_planos WHERE id_fazendeiro = ? ORDER BY id_plano DESC', [$u['id']]));
        }
        out(selectAll($pdo, 'SELECT * FROM vw_financeiro_agronomos WHERE id_agronomo = ?', [$u['id']]));
    }

    // =========================================================================
    // FAZENDAS (Produtor: CRUD completo | Agrônomo: leitura das vinculadas)
    // =========================================================================
    if ($action === 'fazendas') {
        if ($method === 'GET') {
            if ($u['tipo'] === 'produtor') {
                out(selectAll($pdo, 'SELECT * FROM fazenda WHERE id_fazendeiro = ? ORDER BY id_fazenda DESC', [$u['id']]));
            }
            out(selectAll($pdo, 'SELECT DISTINCT f.* FROM fazenda f JOIN plano p ON p.id_fazenda = f.id_fazenda WHERE p.id_agronomo = ? ORDER BY f.id_fazenda DESC', [$u['id']]));
        }

        $owner = producer();
        csrf();
        $op = enumValue('operacao', ['create', 'update', 'delete']);
        if ($op === 'delete') {
            $id = integer('id');
            existsOwned($pdo, 'fazenda', 'id_fazenda', $id, $owner);
            mutation($pdo, 'DELETE FROM fazenda WHERE id_fazenda = ? AND id_fazendeiro = ?', [$id, $owner]);
            out(['sucesso' => true]);
        }

        $nome = required('nome', 150);
        $municipio = required('municipio', 100);
        $uf = strtoupper(required('uf', 2));
        if (!preg_match('/^[A-Z]{2}$/', $uf)) fail('UF inválida.');
        $area = money('area', true);
        $status = enumValue('status', ['ATIVA', 'INATIVA']);

        if ($op === 'create') {
            mutation($pdo, 'INSERT INTO fazenda (id_fazendeiro, nome_fazenda, municipio, uf, area_total, status) VALUES (?, ?, ?, ?, ?, ?)', [$owner, $nome, $municipio, $uf, $area, $status]);
        } else {
            $id = integer('id');
            existsOwned($pdo, 'fazenda', 'id_fazenda', $id, $owner);
            mutation($pdo, 'UPDATE fazenda SET nome_fazenda = ?, municipio = ?, uf = ?, area_total = ?, status = ? WHERE id_fazenda = ? AND id_fazendeiro = ?', [$nome, $municipio, $uf, $area, $status, $id, $owner]);
        }
        out(['sucesso' => true]);
    }

    // =========================================================================
    // PLANOS DE MANEJO (Produtor: CRUD | Agrônomo: Leitura e Atualização de Status)
    // =========================================================================
    if ($action === 'planos') {
        if ($method === 'GET') {
            $where = $u['tipo'] === 'produtor' ? 'p.id_fazendeiro = ?' : 'p.id_agronomo = ?';
            out(selectAll($pdo, "SELECT p.*, f.nome_fazenda, a.nome_completo AS nome_agronomo, prod.nome_completo AS nome_produtor FROM plano p JOIN fazenda f ON f.id_fazenda = p.id_fazenda JOIN engenheiro_agronomo a ON a.id_agronomo = p.id_agronomo JOIN fazendeiro prod ON prod.id_fazendeiro = p.id_fazendeiro WHERE $where ORDER BY p.id_plano DESC", [$u['id']]));
        }

        csrf();
        $op = enumValue('operacao', ['create', 'update', 'delete']);

        if ($u['tipo'] === 'agronomo') {
            if ($op !== 'update') fail('Agrônomos só podem atualizar o status de planos existentes.', 403);
            $id = integer('id');
            ownPlan($pdo, $id, $u);
            $status = enumValue('status', ['NEGOCIACAO', 'AGUARDANDO_PAGAMENTO', 'ATIVO', 'PAUSADO', 'CONCLUIDO', 'ENCERRADO', 'CANCELADO']);
            mutation($pdo, 'UPDATE plano SET status = ? WHERE id_plano = ? AND id_agronomo = ?', [$status, $id, $u['id']]);
            out(['sucesso' => true]);
        }

        $owner = producer();
        if ($op === 'delete') {
            $id = integer('id');
            ownPlan($pdo, $id, $u);
            mutation($pdo, 'DELETE FROM plano WHERE id_plano = ? AND id_fazendeiro = ?', [$id, $owner]);
            out(['sucesso' => true]);
        }

        $fazenda = integer('id_fazenda');
        existsOwned($pdo, 'fazenda', 'id_fazenda', $fazenda, $owner);
        $agronomo = integer('id_agronomo');
        $s = $pdo->prepare("SELECT 1 FROM engenheiro_agronomo WHERE id_agronomo = ? AND status = 'ATIVO'");
        $s->execute([$agronomo]);
        if (!$s->fetchColumn()) fail('Agrônomo indisponível.');

        $valor = money('valor');
        $visitas = integer('quantidade_visitas');
        $status = enumValue('status', ['NEGOCIACAO', 'AGUARDANDO_PAGAMENTO', 'ATIVO', 'PAUSADO', 'CONCLUIDO', 'ENCERRADO', 'CANCELADO']);
        $data = dateValue('data_inicio');
        $periodicidade = required('periodicidade_visita', 100);
        $descricao = field('descricao');

        if ($op === 'create') {
            mutation($pdo, 'INSERT INTO plano (id_fazendeiro, id_agronomo, id_fazenda, valor, quantidade_visitas, periodicidade_visita, data_inicio, descricao, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [$owner, $agronomo, $fazenda, $valor, $visitas, $periodicidade, $data, $descricao ?: null, $status]);
        } else {
            $id = integer('id');
            ownPlan($pdo, $id, $u);
            mutation($pdo, 'UPDATE plano SET id_agronomo = ?, id_fazenda = ?, valor = ?, quantidade_visitas = ?, periodicidade_visita = ?, data_inicio = ?, status = ? WHERE id_plano = ? AND id_fazendeiro = ?', [$agronomo, $fazenda, $valor, $visitas, $periodicidade, $data, $status, $id, $owner]);
        }
        out(['sucesso' => true]);
    }

    // =========================================================================
    // VISITAS TÉCNICAS (Produtor e Agrônomo vinculados ao Plano)
    // =========================================================================
    if ($action === 'visitas') {
        if ($method === 'GET') {
            $where = $u['tipo'] === 'produtor' ? 'p.id_fazendeiro = ?' : 'p.id_agronomo = ?';
            out(selectAll($pdo, "SELECT v.*, p.id_fazenda, f.nome_fazenda FROM visita_manejo v JOIN plano p ON p.id_plano = v.id_plano JOIN fazenda f ON f.id_fazenda = p.id_fazenda WHERE $where ORDER BY v.id_visita DESC", [$u['id']]));
        }

        csrf();
        $op = enumValue('operacao', ['create', 'update', 'delete']);
        if ($op === 'delete') {
            $id = integer('id');
            ownVisit($pdo, $id, $u);
            mutation($pdo, 'DELETE FROM visita_manejo WHERE id_visita = ?', [$id]);
            out(['sucesso' => true]);
        }

        $plano = integer('id_plano');
        ownPlan($pdo, $plano, $u);
        $data = dateValue('data_agendada');
        $status = enumValue('status', ['AGENDADA', 'REALIZADA', 'CONFIRMADA', 'CANCELADA', 'NAO_REALIZADA']);
        $diag = field('diagnostico');

        if ($op === 'create') {
            mutation($pdo, 'INSERT INTO visita_manejo (id_plano, data_agendada, diagnostico, status) VALUES (?, ?, ?, ?)', [$plano, $data . ' 09:00:00', $diag, $status]);
        } else {
            $id = integer('id');
            ownVisit($pdo, $id, $u);
            mutation($pdo, 'UPDATE visita_manejo SET id_plano = ?, data_agendada = ?, diagnostico = ?, status = ? WHERE id_visita = ?', [$plano, $data . ' 09:00:00', $diag, $status, $id]);
        }
        out(['sucesso' => true]);
    }

    // =========================================================================
    // OCORRÊNCIAS NA LAVOURA (Produtor cria/edita/exclui | Agrônomo consulta/responde)
    // =========================================================================
    if ($action === 'ocorrencias') {
        if ($method === 'GET') {
            $where = $u['tipo'] === 'produtor' ? 'o.id_fazendeiro = ?' : 'p.id_agronomo = ?';
            out(selectAll($pdo, "SELECT o.*, p.id_fazenda, f.nome_fazenda FROM ocorrencia o JOIN plano p ON p.id_plano = o.id_plano JOIN fazenda f ON f.id_fazenda = p.id_fazenda WHERE $where ORDER BY o.id_ocorrencia DESC", [$u['id']]));
        }

        csrf();
        $op = enumValue('operacao', ['create', 'update', 'delete']);

        if ($op === 'delete') {
            $owner = producer();
            $id = integer('id');
            ownOccurrence($pdo, $id, $u);
            mutation($pdo, 'DELETE FROM ocorrencia WHERE id_ocorrencia = ? AND id_fazendeiro = ?', [$id, $owner]);
            out(['sucesso' => true]);
        }

        $plano = integer('id_plano');
        $planRow = ownPlan($pdo, $plano, $u);
        $desc = required('descricao', 65000);
        $status = enumValue('status', ['ABERTA', 'EM_ANALISE', 'RESOLVIDA', 'CANCELADA']);

        if ($op === 'create') {
            $owner = producer();
            mutation($pdo, 'INSERT INTO ocorrencia (id_plano, id_fazendeiro, descricao, status) VALUES (?, ?, ?, ?)', [$plano, $owner, $desc, $status]);
        } else {
            $id = integer('id');
            ownOccurrence($pdo, $id, $u);
            mutation($pdo, 'UPDATE ocorrencia SET id_plano = ?, descricao = ?, status = ? WHERE id_ocorrencia = ?', [$plano, $desc, $status, $id]);
        }
        out(['sucesso' => true]);
    }

    // =========================================================================
    // CHAT / CONVERSAS E MENSAGENS (Persistência Real)
    // =========================================================================
    if ($action === 'conversas' && $method === 'GET') {
        if ($u['tipo'] === 'produtor') {
            out(selectAll($pdo, "SELECT c.id_conversa, c.id_agronomo, c.status, a.nome_completo AS contato_nome, a.especialidade AS contato_detalhe FROM conversa c JOIN engenheiro_agronomo a ON a.id_agronomo = c.id_agronomo WHERE c.id_fazendeiro = ? ORDER BY c.id_conversa DESC", [$u['id']]));
        }
        out(selectAll($pdo, "SELECT c.id_conversa, c.id_fazendeiro, c.status, f.nome_completo AS contato_nome, f.email AS contato_detalhe FROM conversa c JOIN fazendeiro f ON f.id_fazendeiro = c.id_fazendeiro WHERE c.id_agronomo = ? ORDER BY c.id_conversa DESC", [$u['id']]));
    }

    if ($action === 'iniciar_conversa' && $method === 'POST') {
        csrf();
        $owner = producer();
        $idAgronomo = integer('id_agronomo');

        $sAgr = $pdo->prepare("SELECT id_agronomo, nome_completo FROM engenheiro_agronomo WHERE id_agronomo = ? AND status = 'ATIVO'");
        $sAgr->execute([$idAgronomo]);
        $agr = $sAgr->fetch();
        if (!$agr) fail('Agrônomo não encontrado.', 404);

        $sConv = $pdo->prepare('SELECT id_conversa FROM conversa WHERE id_fazendeiro = ? AND id_agronomo = ? LIMIT 1');
        $sConv->execute([$owner, $idAgronomo]);
        $convId = $sConv->fetchColumn();

        if (!$convId) {
            mutation($pdo, 'INSERT INTO conversa (id_fazendeiro, id_agronomo, status) VALUES (?, ?, ?)', [$owner, $idAgronomo, 'ABERTA']);
            $convId = (int)$pdo->lastInsertId();
        }
        out(['id_conversa' => (int)$convId, 'contato_nome' => $agr['nome_completo']]);
    }

    if ($action === 'mensagens' && $method === 'GET') {
        $idConv = integer('id_conversa', $_GET);
        $col = $u['tipo'] === 'produtor' ? 'id_fazendeiro' : 'id_agronomo';
        $s = $pdo->prepare("SELECT 1 FROM conversa WHERE id_conversa = ? AND $col = ?");
        $s->execute([$idConv, $u['id']]);
        if (!$s->fetchColumn()) fail('Conversa não encontrada.', 404);

        out(selectAll($pdo, 'SELECT id_mensagem, remetente, mensagem, data_envio FROM mensagem WHERE id_conversa = ? ORDER BY id_mensagem ASC', [$idConv]));
    }

    if ($action === 'enviar_mensagem' && $method === 'POST') {
        csrf();
        $idConv = integer('id_conversa');
        $texto = required('mensagem', 5000);
        $col = $u['tipo'] === 'produtor' ? 'id_fazendeiro' : 'id_agronomo';

        $s = $pdo->prepare("SELECT 1 FROM conversa WHERE id_conversa = ? AND $col = ? AND status = 'ABERTA'");
        $s->execute([$idConv, $u['id']]);
        if (!$s->fetchColumn()) fail('Conversa indisponível ou encerrada.', 403);

        $remetente = $u['tipo'] === 'produtor' ? 'FAZENDEIRO' : 'AGRONOMO';
        mutation($pdo, 'INSERT INTO mensagem (id_conversa, remetente, mensagem) VALUES (?, ?, ?)', [$idConv, $remetente, $texto]);
        out(['sucesso' => true]);
    }

    fail('Ação desconhecida.', 404);

} catch (PDOException $e) {
    error_log('Erro API: ' . $e->getMessage());
    if ($e->getCode() === '23000') {
        fail('Registro duplicado ou relacionado a outros dados. Verifique os campos.', 409);
    }
    fail('Erro interno ao processar a solicitação.', 500);
} catch (Throwable $e) {
    error_log('Erro inesperado API: ' . $e->getMessage());
    fail('Erro interno no servidor.', 500);
}
