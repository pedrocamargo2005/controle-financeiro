# Agente local do WhatsApp

## Jeito fácil (Windows): abra os arquivos na ordem

| Arquivo | Quando |
|---|---|
| `1-INSTALAR.bat` | uma vez (precisa do Node.js LTS instalado) |
| `2-COLOCAR-SENHA-DO-ROBO.bat` | uma vez |
| `3-CONECTAR-WHATSAPP.bat` | uma vez (QR Code no celular) |
| `4-TESTAR-LEITURA.bat` | para conferir o que o robô enxerga (não grava nada) |
| `5-IMPORTAR-HISTORICO.bat` | clique duplo: lê o grupo inteiro, do início até hoje (primeira vez). Ou arraste em cima dele o .zip de uma conversa exportada |
| `6-LER-WHATSAPP-AGORA.bat` | leitura manual, quando quiser |
| `7-ATIVAR-AUTOMATICO.bat` | uma vez: liga a leitura automática a cada 3 dias |

## Detalhes

Roda no computador onde o WhatsApp Web será conectado. Passo a passo completo em
[../docs/INSTALACAO.md](../docs/INSTALACAO.md#4-agente-local-do-whatsapp-computador-onde-o-whatsapp-web-fica).

| Comando | O que faz |
|---|---|
| `npm run conectar` | conecta o WhatsApp Web (QR Code), uma única vez |
| `npm run diagnostico` | mostra o que o agente lê do grupo, sem gravar |
| `npm run sincronizar` | lê as mensagens novas agora (`-- --simular` para só testar) |
| `npm run verificar` | lê somente se passaram 3 dias (usado pelo agendamento) |
| `npm run importar -- arquivo.zip --obra "NOVA ALVORADA"` | importa conversa exportada |
| `node src/agente.mjs testar imagem.jpg` | mostra o que é extraído de um comprovante |

Arquivos locais que **nunca** vão para o GitHub: `.env` (credenciais),
`perfil-whatsapp/` (sessão do WhatsApp) e `dados/` (registros).
