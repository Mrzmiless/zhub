# zhub

Hub desktop local para distribuir apps, jogos e packs. Sem contas, sem login e sem
perfis: cada pessoa instala o zhub, vê o catálogo e ativa nas Definições as tags que quer
esconder.

## Stack

- **Electron 45** + **electron-vite 6** + **Vite 8**
- **React 19** + **TypeScript**
- **lucide-react** para ícones SVG monocromáticos (stroke 1.5px)
- **electron-updater** para atualizações da app via GitHub Releases
- **extract-zip** para arquivos `.zip`
- **electron-builder** para instaladores (NSIS no Windows)
- IPC tipado entre processo principal e renderer, com `sandbox`, `contextIsolation` e sem
  `nodeIntegration`

## Começar

```bash
npm install
npm run dev
```

| Comando             | O que faz                                    |
| ------------------- | -------------------------------------------- |
| `npm run dev`       | App em desenvolvimento com HMR               |
| `npm run start`     | Pré-visualiza o último build                 |
| `npm run build`     | Typecheck + build para `out/`                |
| `npm run dist`      | Build + instalador para o sistema atual      |
| `npm run dist:win`  | Instalador Windows (NSIS) em `dist/`         |
| `npm run typecheck` | Valida tipos do main/preload e do renderer   |

Requisitos: Node.js 20+ e npm.

React, lucide-react e restantes dependências do renderer estão em `devDependencies`
porque o Vite as inclui no bundle; assim o `app.asar` não leva `node_modules`.
`electron-updater` e `extract-zip` ficam em `dependencies` porque correm no main.

## Como funciona

1. O zhub arranca com um splash e, se `checkUpdatesOnStartup` estiver ativo, procura
   atualizações da **app** e da **lista** antes de abrir a loja.
2. Se houver novidades, pergunta o que atualizar. A app usa `electron-updater`; a lista
   é um JSON remoto aplicado de forma atómica.
3. Na loja, itens com uma tag desativada ficam **escondidos** (não são apenas filtrados
   visualmente).
4. Cada item pode ser um download simples, um `.zip` extraído automaticamente ou um
   script de instalação. Scripts estão desativados por omissão e exigem opt-in +
   confirmação em cada instalação.

## Catálogo

O catálogo local vive em `resources/catalog.json` e é validado no processo principal
antes de chegar ao renderer. A versão remota é lida de
`https://raw.githubusercontent.com/Mrzmiless/zhub/main/resources/catalog.json`.

```jsonc
{
  "schemaVersion": 2,
  "version": "2026.12.06.1",       // versão da lista (independente da app)
  "updatedAt": "2026-12-06T16:00:00Z",
  "notes": "Novidades desta lista.",
  "minAppVersion": "0.2.0",        // opcional: bloqueia listas demasiado novas
  "items": [
    {
      "id": "meu-jogo",            // minúsculas, números, . _ -
      "name": "Meu Jogo",
      "description": "Descrição curta para o cartão.",
      "version": "1.2.0",
      "kind": "game",              // app | game | tool | pack
      "author": "eu",
      "tags": ["jogos", "beta"],   // o utilizador esconde tags nas Definições
      "sizeBytes": 524288000,
      "artifact": {
        "url": "https://exemplo.com/meu-jogo-1.2.0.zip",
        "fileName": "meu-jogo-1.2.0.zip",
        "sha256": "…64 caracteres hex…"
      },
      "install": { "type": "archive" },
      "launch": { "executable": "MeuJogo.exe", "args": [] }
    }
  ]
}
```

### Tipos de instalação

| `install.type` | Comportamento |
| -------------- | ------------- |
| `download` | Descarrega o ficheiro para `library/<id>/`. Checksum obrigatório para `app`, `game` e `tool`. |
| `archive` | Descarrega um `.zip` com SHA-256 obrigatório e extrai para `library/<id>/`. Protegido contra path traversal e symlinks. |
| `script` | Descarrega um `.ps1`, `.cmd` ou `.bat` com SHA-256 obrigatório e executa. Requer `allowScripts` nas Definições e confirmação na UI. Timeout de 10 min e log em `install.log`. |

- `launch.executable` é relativo à pasta do item e só pode abrir `.exe` (ou abrir a pasta
  quando não existe).
- `launch.args` e `install.args` são arrays de strings, nunca uma linha de shell.
- O zhub não executa instaladores `.exe`/`.msi` descarregados.

Para publicar uma nova lista, edita `resources/catalog.json`, sobe a `version` e faz push
para `main`. A app usa a lista do utilizador se a versão for igual ou superior à
empacotada, com fallback automático para a lista incluída.

## Atualizações

- **App** — `electron-updater` com GitHub Releases do repositório
  `Mrzmiless/zhub`. O `electron-builder.yml` configura o `publish` e o workflow gera
  `latest.yml` para o updater.
- **Lista** — JSON remoto com `version`; o splash pergunta antes de aplicar, exceto se
  `autoApplyCatalogUpdates` estiver ligado. Listas com `minAppVersion` superior à app
  instalada ficam bloqueadas.
- Podes verificar manualmente em **Definições → Atualizações**.

### Criar uma release

```bash
npm version patch        # ou minor / major: atualiza package.json
git push && git push --tags
```

O workflow em `.github/workflows/release.yml` corre em tags `v*`, compila no Windows e
publica o instalador + `latest.yml` com `GITHUB_TOKEN`.

O `0.1.0` não tinha updater: a primeira instalação de `0.2.0` é manual. A partir daí, as
versões seguintes chegam pelo splash. Ainda não há assinatura de código, por isso o
SmartScreen pode avisar.

## Preferências

Guardadas em `%APPDATA%\zhub\preferences.json`:

- `disabledTags` — tags escondidas da loja
- `checkUpdatesOnStartup` — procurar atualizações no arranque (ligado por omissão)
- `autoApplyCatalogUpdates` — aplicar listas novas sem perguntar (desligado por omissão)
- `allowScripts` — permitir scripts de instalação (desligado por omissão)

## Segurança

- `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`
- preload mínimo: só expõe métodos IPC tipados
- validação de IDs, URLs, nomes de ficheiro, tags, argumentos e caminhos no main
- downloads apenas HTTPS (HTTP só para localhost em desenvolvimento)
- SHA-256 obrigatório para archives, scripts e itens `app`/`game`/`tool`
- escrita confinada à biblioteca da app; nunca se escreve fora dela
- extração de `.zip` protegida contra path traversal e links simbólicos
- scripts só correm com opt-in explícito, confirmação na UI, timeout e log
- `openPath` só em executáveis dentro da pasta instalada do item
- janelas novas negadas; links `https://` abrem no browser do sistema
- permissões (câmara, microfone, etc.) negadas por omissão
- CSP injetada apenas no build de produção

Antes de distribuir a amigos, considera ainda:

1. **Assinatura de código** do executável Windows (EV/OV certificate). Sem isso o
   SmartScreen vai avisar. Configura `CSC_LINK`/`CSC_KEY_PASSWORD`.
2. **Assinatura do catálogo remoto** (ex.: Ed25519) para que ninguém altere URLs e
   checksums.
3. **Logs e crash reporting** e limites de tamanho/rate nos downloads.

## Dados locais

- Preferências: `%APPDATA%\zhub\preferences.json`
- Catálogo atualizado: `%APPDATA%\zhub\catalog.json` (backup em `catalog.backup.json`)
- Instalados: `%APPDATA%\zhub\installed.json`
- Biblioteca: `%APPDATA%\zhub\library\<id>\`

Em macOS/Linux os caminhos seguem o `app.getPath('userData')` do Electron.

## Estrutura

```
src/
  main/                  processo principal (Node + Electron)
    services/            catálogo, preferências, downloads, atualizações, instalação
    ipc/                 handlers IPC validados
  preload/               ponte segura (contextBridge) para o renderer
  renderer/              React + CSS + ícones SVG
  shared/                tipos e comparação de versões partilhados
resources/
  catalog.json           lista empacotada (fallback)
  app-config.json        owner/repo e URL do catálogo remoto
  icon.png               ícone da janela e dos instaladores
.github/workflows/       release automática em tags v*
electron-builder.yml     configuração dos instaladores e publish
```

## Próximos passos sugeridos

- [ ] Assinatura de código e assinatura do catálogo
- [ ] Histórico de versões e canal beta
- [ ] Testes automáticos (Vitest para serviços, Playwright para E2E)
- [ ] Suporte a desinstalação assistida de scripts
