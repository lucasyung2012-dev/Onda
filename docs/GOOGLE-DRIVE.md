# Ligar o Onda ao Google Drive

Faça uma vez só, na sua conta Google. O Onda usa apenas uma **pasta escondida dele** no Drive (`drive.appdata`): não enxerga nenhum outro arquivo.

O ID do cliente já está em `js/google.js` (22/12/2026). Se ele ficar vazio, o app e o robô voltam para o Dropbox.

## 1. Criar o ID do cliente

1. Abra <https://console.cloud.google.com/> e crie um **projeto novo** chamado `Onda`. Não use o do Coliseu: os dois ficariam na mesma pasta e na mesma permissão.
2. Em **APIs e serviços → Biblioteca**, procure **Google Drive API** e clique em **Ativar**.
3. Em **Google Auth Platform** (tela de consentimento):
   - Público: **Externo**. Nome do app: `Onda`. E-mail: o seu.
   - Em **Acesso a dados**, adicione o escopo `https://www.googleapis.com/auth/drive.appdata`.
   - Em **Público-alvo**, clique em **Publicar app** (fica "Em produção"). Em modo de teste, a chave do robô vence em 7 dias.
4. Em **Clientes → Criar cliente**, tipo **Aplicativo da Web**, nome `Onda web`:
   - **Origens JavaScript autorizadas**: `https://lucasyung2012-dev.github.io`
   - **URIs de redirecionamento autorizados**: `https://developers.google.com/oauthplayground` (só para o passo 2)
5. Copie o **ID do cliente** (termina em `.apps.googleusercontent.com`). Ele não é segredo e vai em `js/google.js`.
6. Guarde a **chave secreta do cliente**. Ela **é** segredo: nunca no código nem no chat.

## 2. Dar a autorização do robô

O robô roda sozinho no GitHub e não consegue tocar em "Entrar com Google". Por isso ele tem uma chave própria.

1. Abra <https://developers.google.com/oauthplayground> (é uma página do Google).
2. Na engrenagem, marque **Use your own OAuth credentials** e cole o ID e a chave secreta do cliente.
3. Na caixa de escopos à esquerda, escreva `https://www.googleapis.com/auth/drive.appdata` e clique em **Authorize APIs**. Entre com a **mesma conta Google** que você usa no Onda.
4. Clique em **Exchange authorization code for tokens** e copie o **Refresh token**.
5. No GitHub, em **Onda → Settings → Secrets and variables → Actions → New repository secret**, crie:
   - `GOOGLE_CLIENT_SECRET`: a chave secreta do cliente
   - `GOOGLE_REFRESH_TOKEN`: o refresh token

Deixe o `DROPBOX_REFRESH_TOKEN` lá por enquanto: o robô usa o Dropbox até o primeiro aparelho entrar no Drive.

## 3. Trocar os aparelhos

Faça em todos no mesmo dia, **depois** do passo 2. Em cada um: **Meu Onda → Entrar com Google**. Os dados do Dropbox vão junto, e o arquivo antigo fica lá como cópia de segurança.

## 4. Login que dura (Cloudflare)

Sem isto, o app pede **Toque para reconectar** a cada hora. É o mesmo esquema do Coliseu, com um programa só do Onda. Grátis e sem cartão: se pedir cartão, pare.

1. **Google Cloud**, projeto Onda → **Clientes → Onda web → URIs de redirecionamento autorizados**: adicione `https://lucasyung2012-dev.github.io/Onda/` (com a barra no fim) e salve.
2. **dash.cloudflare.com** → **Compute (Workers) → Workers & Pages → Create → Create Worker**. Nome: `onda-robo`. **Deploy**.
3. **Edit code**: apague tudo, cole o conteúdo de [`worker/google.js`](../worker/google.js) e toque em **Deploy**.
4. **Settings → Variables and Secrets → Add**:
   - tipo **Text**, nome `GOOGLE_CLIENT_ID`: o ID do cliente do Onda (está em `js/google.js`)
   - tipo **Secret**, nome `GOOGLE_CLIENT_SECRET`: a chave secreta do Onda (a mesma do GitHub)
5. Abra o endereço do programa. Tem que aparecer `{"robo":"onda","google":true}`.
6. Coloque o endereço em `ROBO_URL`, em `js/google.js`. Depois disso, cada aparelho entra com o Google mais uma vez.

## 5. Despertador das 7h (mesmo programa da Cloudflare)

O relógio do GitHub atrasa horas. O `onda-robo` chama o robô da manhã às 5h50 (e tenta de novo às 6h20 e 6h50, se precisar).

1. **GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token**: só o repositório `Onda`, permissão **Actions: Read and write**.
2. **onda-robo → Edit code**: cole de novo o `worker/google.js` e toque em **Deploy**.
3. **Settings → Variables and Secrets → Add**: tipo **Secret**, nome `GITHUB_TOKEN`.
4. **Settings → Triggers → Add → Cron**: `50 8 * * *` e `20,50 9 * * *` (UTC).
5. O endereço do programa tem que mostrar `"despertador":true`.

## Bom saber

- Sem o passo 4, o acesso do Google vale cerca de 1 hora. Depois o app mostra **Toque para reconectar**; enquanto isso, tudo fica salvo no aparelho. Uma sugestão de tema só chega ao robô depois de reconectar.
- "Desconectar este aparelho" só esquece o acesso ali. Se você remover o Onda na página de segurança da conta Google, todos os aparelhos **e o robô** perdem o acesso.
