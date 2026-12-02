# 🌿 MIPsystem — Sistema de Manejo Integrado de Pragas

![Status](https://img.shields.io/badge/Status-Finalizado-2ea44f?style=flat-square)
![Front-end](https://img.shields.io/badge/Front--end-HTML5%20%7C%20CSS3%20%7C%20JavaScript%20(ES6%2B)-007ec6?style=flat-square)
![Back-end](https://img.shields.io/badge/Back--end-PHP%208%20(PDO)-777BB4?style=flat-square)
![Banco de Dados](https://img.shields.io/badge/Banco%20de%20Dados-MySQL%208%20%2F%20MariaDB-4479A1?style=flat-square)

## 👥 Integrantes
* **Ícaro Bantim Piazentim** — 117993
* **Gabriel Pimenta** — 117507
* **Pietro Silva** — 119462
* **Matheus Domene** — 119129
* **Guilherme Caetano** — 118533

---

## 📌 Sobre o Projeto

O **MIPsystem** é uma plataforma web completa (Full Stack) voltada para a vigilância contínua, consultoria técnica e o Manejo Integrado de Pragas (MIP) na agricultura. O sistema conecta **Produtores Rurais** e **Engenheiros Agrônomos**, permitindo o gerenciamento de propriedades, contratação de planos de manejo, agendamento de visitas técnicas, registro de ocorrências na lavoura, troca de mensagens e emissão de relatórios gerenciais.

O projeto integra os conhecimentos das disciplinas de **Programação para Web (I e II)** e **Banco de Dados (I e II)**, evoluindo de um protótipo estático para uma aplicação dinâmica em arquitetura de três camadas integrada a um banco de dados relacional.

---

## 🚀 Tecnologias e Arquitetura Aplicada

### 🎨 Front-end (Interface & Experiência do Usuário)
* **HTML5 Semântico & SPA (Single Page Application):** Navegação fluida entre visões (`.view-section`) sem recarregamento de página.
* **CSS3 Moderno & Design System:**
  * Uso de **Design Tokens** (`:root`) para padronização de paleta de cores, sombras, bordas e transições.
  * Layouts responsivos combinando **CSS Grid (2D)** (vitrine de agrônomos e filtros) e **Flexbox (1D)** (barra de navegação, cards, chat e modais).
  * Feedbacks visuais dinâmicos com **Toast Notifications**, badges de status semânticos e estados de foco acessíveis.
* **JavaScript Vanilla (ES6+):**
  * Comunicação assíncrona com o servidor via **Fetch API** (`async/await`) consumindo respostas em JSON.
  * Sanitização de strings no DOM (`safe()`) para prevenção contra ataques **XSS** (Cross-Site Scripting).
  * Filtros em tempo real (*Live Search* por nome, estado/UF e especialidade) e máscaras dinâmicas de formulário (CPF e Telefone).

### ⚙️ Back-end & Segurança (PHP 8)
* **API RESTful Centralizada (`api.php`):** Endpoints organizados por ação (`?acao=...`) com respostas padronizadas em JSON e códigos de status HTTP semânticos (`200`, `400`, `401`, `403`, `404`, `405`, `409`, `500`).
* **Acesso a Dados com PDO (`conexao.php`):** Uso exclusivo de **Prepared Statements** com emulação desativada (`ATTR_EMULATE_PREPARES => false`), garantindo proteção total contra **SQL Injection**.
* **Autenticação e Controle de Acesso (RBAC):**
  * Criptografia segura de senhas com `password_hash()` e `password_verify()`.
  * Gerenciamento de sessões PHP (`session_regenerate_id`, cookies `HttpOnly` e `SameSite=Lax`).
  * Controle de permissões distinto para perfis de **Produtor Rural** e **Engenheiro Agrônomo**, incluindo verificação de propriedade (*ownership*) em todas as operações.
* **Proteção CSRF:** Geração e validação criptográfica (`hash_equals`) de tokens CSRF em todas as requisições de mutação (`POST`).

### 🗄️ Banco de Dados Relacional (MySQL / MariaDB)
* **Modelagem Relacional (`banco.sql`):** Estrutura normalizada com chaves primárias, chaves estrangeiras (`ON DELETE RESTRICT` / `CASCADE`), restrições de domínio (`ENUM`) e regras de integridade (`CHECK`).
* **Módulos Persistidos:**
  * **Usuários:** `fazendeiro` e `engenheiro_agronomo`
  * **Propriedades e Atendimento:** `fazenda`, `conversa` e `mensagem`
  * **Operação Técnica:** `plano`, `visita_manejo`, `ocorrencia` e `avaliacao`
  * **Financeiro:** `configuracao_comissao`, `pagamento`, `saldo_plano` e `saque`
* **Relatórios Gerenciais (Views BD II):**
  * `vw_relatorio_planos`: Consolida planos, fazendas, produtores, agrônomos e contagem de ocorrências via `INNER JOIN` e `SubSelect`.
  * `vw_financeiro_agronomos`: Consolida indicadores financeiros e planos ativos por especialista utilizando `LEFT JOIN`, funções de agregação (`COUNT`, `SUM`) e `SubSelect`.

---

## 📂 Estrutura de Arquivos

```text
MIPsystem/
├── index.php       # Interface principal (SPA), formulários e modais
├── styles.css      # Estilização completa, responsividade e Design Tokens
├── script.js       # Lógica de interface, validações e consumo da API via Fetch
├── api.php         # Endpoints REST, autenticação, regras de negócio e segurança
├── conexao.php     # Configuração de conexão PDO com o banco de dados MySQL
├── banco.sql       # Script DDL completo (tabelas, constraints e views)
└── README.md       # Documentação do projeto
```

---

## 🔧 Como Executar o Projeto Localmente

1. **Ambiente:** Certifique-se de ter um servidor local com **PHP 8.0+** e **MySQL 8.0+ / MariaDB** (ex.: XAMPP, Laragon, WAMP ou Docker).
2. **Banco de Dados:**
   * Acesse seu gerenciador MySQL (phpMyAdmin, MySQL Workbench ou terminal).
   * Importe ou execute o script `banco.sql` para criar o banco `sistema_agricola`, suas tabelas e views.
3. **Configuração da Conexão:**
   * Verifique se as credenciais em `conexao.php` correspondem ao seu ambiente (`localhost`, banco `sistema_agricola`, usuário `root`, senha `''` ou defina via variáveis de ambiente `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS`).
4. **Execução:**
   * Coloque os arquivos na pasta pública do servidor (ex.: `htdocs/mipsystem`).
   * Acesse `http://localhost/mipsystem/index.php` no navegador.
