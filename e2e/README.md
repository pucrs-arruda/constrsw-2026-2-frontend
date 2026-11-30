# E2E frontend (Playwright)

Suite fim-a-fim da SPA Closed CRAS cobrindo telas já implementadas (login, shell/home, placeholders de domínio, UX-EMPLOYEES e UX-ROOMS).

## Pré-requisitos

Stack Compose com pelo menos:

- `frontend` (`http://127.0.0.1:4200`)
- `oauth` (`8181`)
- `keycloak` (`8081`)
- `employees` (`8184`)
- `rooms` (`8189`) e `classes` (`8182`) — para a UX-ROOMS
- `api` / BFF (identidade `/api/v1/identidade/me`)

```bash
docker compose up -d --build postgresql keycloak oauth employees rooms classes bff frontend
```

## Comandos

Na pasta `frontend/`:

```bash
npm run e2e
npm run e2e:ui
npm run e2e:report
```

## Massa de dados

- Prefixo estável `E2E-` em matrícula/nome.
- `global-setup` e `afterAll` fazem purge (DELETE) — suite idempotente.
- Seed via API do serviço `employees` (não pela UI).
- Garante realm role `funcionario` no usuário de lab (`admin@pucrs.br` por padrão), necessária para CTAs de escrita.

## BFF → employees

A UI chama `/api/v1/employees*` no BFF (`api` / porta `8180`). O módulo `EmployeesModule` no BFF faz proxy pass-through para o serviço `employees`. Seed/purge do harness ainda usam a API do domínio em `E2E_EMPLOYEES_URL` (mais rápido e estável).

## BFF → resources (`resources.spec.ts`)

A UI, o seed e o purge dos recursos `E2E-` (DELETE lógico) usam `/api/v1/resources*` no BFF. Precisa de `resources` e `reservations` no ar, além de `oauth`, `keycloak` e `bff`.

## Variáveis opcionais

| Variável | Default |
|---|---|
| `E2E_BASE_URL` | `http://127.0.0.1:4200` |
| `E2E_OAUTH_URL` | `http://127.0.0.1:8181` |
| `E2E_BFF_URL` | `http://127.0.0.1:8180` |
| `E2E_EMPLOYEES_URL` | `http://127.0.0.1:8184` |
| `E2E_KEYCLOAK_URL` | `http://127.0.0.1:8081` |
| `E2E_USERNAME` / `E2E_PASSWORD` | `admin@pucrs.br` / `a12345678` |

Não commitar `.env` com segredos.

## Evidência visual da execução

A configuração padrão grava vídeo, trace e captura **só quando um teste falha** — é o certo no dia
a dia, porque gravar centenas de execuções verdes custa tempo e disco sem acrescentar nada.

Para o caso oposto, provar que a suíte passou, há uma execução de evidência:

```bash
npm run e2e:evidencia      # roda a suíte inteira gravando tudo
npm run e2e:evidencia:ver  # abre o relatório no navegador
```

Ela usa `playwright.evidencia.config.ts`, que reaproveita a configuração padrão e só liga
`trace`, `video` e `screenshot` em `on`. Produz, em `e2e-evidencia/` (fora do Git, por tamanho):

| | |
|---|---|
| `relatorio/` | relatório HTML navegável: cada teste com vídeo, trace e capturas |
| `artefatos/` | os vídeos `.webm` e os `trace.zip` por teste |
| `resultado.json` | o mesmo resultado em JSON, para conferir sem abrir o navegador |

Além do que o Playwright grava sozinho, os testes da UX-ROOMS anexam **capturas rotuladas** nos
pontos que importam — `helpers/evidencia.ts`. Cada uma vira um passo nomeado no relatório, tirada
**depois** do `expect`, então a imagem mostra a tela já no estado verificado:

- Lista de salas aberta pelo menu, com a sala do teste
- Coluna Turmas semestre contando a turma vinda da composição T3
- Detalhe com a turma do semestre e o recurso de acessibilidade
- Formulário de nova sala aberto
- Sala criada pelo formulário já na lista
- Confirmação antes de excluir
- Sala excluída logicamente sumiu da lista
- Filtro aplicado e refletido na URL
- Detalhe em 360px com o caminho de volta

Para apresentar: rode `npm run e2e:evidencia`, abra com `npm run e2e:evidencia:ver`, mostre o
cabeçalho (`Passed 27 / Failed 0`) e abra um teste para ver os passos, as capturas e o trace.
