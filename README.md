# Portfólio CL DEV — Caio Lopes

Site estático (HTML, CSS e JavaScript puro). Mesma identidade de antes: fundo escuro, laranja, vidro, logo e raposa.

## O que tem na home (`index.html`)
- **Animações**: rede de partículas no topo que reage ao mouse, título surgindo palavra por palavra, terminal digitando, contadores, faixa de tecnologias rolando, cards com inclinação 3D e holofote, botões magnéticos, cursor com brilho, barra de progresso da rolagem e menu que marca a seção atual.
- **Laboratório** (`#laboratorio`): quatro cards com prévias ao vivo levando para os projetos abaixo.
- **Apps funcionando** (`#portfolio`), dentro dos celulares:
  - **FinPay**: saldo, cartão que vira e bloqueia, gastos por categoria, Pix com detecção de chave (CPF/CNPJ com dígito verificador, e-mail, celular, aleatória), limite noturno, confirmação segurando o botão e "copia e cola" no padrão EMV com CRC16.
  - **DevFood**: cardápio, carrinho, cupons `DEV10`, `FRETEGRATIS` e `PIZZA2`, e rastreio com rota calculada pelo algoritmo A*.
  - **ParkSmart**: vagas mudando ao vivo, placa Mercosul, tarifa com teto diário, contagem regressiva, renovação e histórico.
  - **NexusCloud**: métricas com autoescala e um benchmark real em SQLite (200 mil linhas, plano de execução e índice).

## Projetos do laboratório (`projetos/`)
| Página | O que é | Código |
|---|---|---|
| `rotas.html` | RotaLab: roteirização com vários caminhões (Clarke & Wright, 2-opt, realocação e troca) | `js/rotalab/` |
| `planilha.html` | CalcJS: planilha com parser de fórmulas, grafo de dependências, ciclos, desfazer e CSV | `js/calc/` |
| `cripto.html` | CriptoLab: AES-256-GCM + PBKDF2, ECDH, hashes, JWT HS256 e análise de senhas | `js/cripto/` |
| `devfood-banco.html` | DevFood DB: banco de dados completo em SQLite no navegador | `js/db/`, `js/dbconsole.js` |

Base visual das páginas do laboratório: `css/lab.css` e `js/lab.js`. Estilos e animações da home: `css/home.css`, `js/home.js` e `js/apps.js`.

## Testar localmente
O SQLite (`vendor/sql-wasm.wasm`) e a Web Crypto pedem um servidor (ou HTTPS). Na pasta do projeto:

```
python3 -m http.server 8000
```

e abra `http://localhost:8000`.

## Print do premiatta.com
Salve um print da página inicial como `images/projetos/premiatta.webp` (1280x800). Ele aparece no lugar da tela em HTML automaticamente.
