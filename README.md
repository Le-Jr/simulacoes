# Simulações

Coleção de simulações interativas de física e química, onde o comportamento visual emerge das regras implementadas em TypeScript.

## Simulações

- **Partículas** (`/particles`) — pequenas regras criam movimentos surpreendentes.
- **O ar empurra** (`/gas-pressure`) — pressão do ar em todas as direções.
- **Queda e lançamento** (`/free-fall`) — movimento sob gravidade.
- **Ondas e som** (`/sound-waves`) — propagação de ondas e som.

Cada simulação possui uma especificação em `specs/<name>.md`.

## Stack

- [Next.js](https://nextjs.org/) 16 (App Router)
- [React](https://react.dev/) 19
- [TypeScript](https://www.typescriptlang.org/)
- [Tailwind CSS](https://tailwindcss.com/) 4
- [Three.js](https://threejs.org/) (simulações 3D, como queda livre)
- [Vitest](https://vitest.dev/) (testes)

## Começando

Instale as dependências e inicie o servidor de desenvolvimento:

```bash
npm install
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000) no navegador.

## Scripts

| Comando | Descrição |
| --- | --- |
| `npm run dev` | Inicia o servidor de desenvolvimento |
| `npm run build` | Gera o build de produção |
| `npm run start` | Inicia o servidor de produção |
| `npm run lint` | Executa o ESLint |
| `npm run test` | Executa os testes com Vitest |

## Estrutura

```text
app/          # Rotas e páginas (uma rota por simulação)
components/   # Canvas e componentes de UI
lib/          # Física e lógica pura em TypeScript
specs/        # Especificações de cada simulação
public/       # Assets estáticos
```

## Convenções

- Código e comentários em inglês; texto de tela em português brasileiro.
- Física em `lib/`, renderização/UI em `components/`.
- Movimento vem da física, nunca desenhado manualmente.
- Three.js apenas onde 3D agrega valor; canvas 2D nas demais simulações.
- Sem novos pacotes npm, a menos que solicitado.
- Commits no padrão [Conventional Commits](https://www.conventionalcommits.org/).
