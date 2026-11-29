# Pergunte ao Onda: como colocar o porteiro no ar

O botão **Perguntar** do app conversa com um "porteiro": um pequeno programa na Cloudflare que guarda a chave do Groq. A chave nunca vai para o app. É grátis: o plano gratuito da Cloudflare dá 100 mil pedidos por dia, e o porteiro limita a 10 perguntas por dia por aparelho.

## 1. Criar o Worker (uns 10 minutos)

1. Abra **dash.cloudflare.com** e crie uma conta gratuita. Aceitar os termos é com você. Não precisa de cartão: se pedir, pare e me avise.
2. No menu da esquerda, vá em **Compute (Workers) → Workers & Pages → Create → Create Worker**.
3. Dê o nome `onda-pergunte` e clique em **Deploy**. Ele cria um exemplo "Hello World".
4. Clique em **Edit code**. Apague tudo, cole o conteúdo de `worker/pergunte.js` (deste repositório) e clique em **Deploy**.

## 2. Guardar a chave do Groq (como secret)

1. No Worker `onda-pergunte`, vá em **Settings → Variables and Secrets → Add**.
2. Em Type, escolha **Secret**. Em Name, coloque `GROQ_API_KEY`. Em Value, cole a sua chave do Groq. Clique em **Deploy**.
3. Não mande a chave no chat.

## 3. Limite por dia (recomendado)

1. No menu, vá em **Storage & Databases → KV → Create**. Dê o nome `onda-limites`.
2. Volte ao Worker e vá em **Settings → Bindings → Add → KV namespace**. Em Variable name, coloque `LIMITES` e escolha `onda-limites`. Clique em **Deploy**.

Sem esse passo funciona igual, só que sem o limite de 10 por aparelho.

## 4. Me passar o endereço

No topo da página do Worker aparece um endereço parecido com `https://onda-pergunte.SEU-NOME.workers.dev`. Ele **não** é segredo. Me mande esse endereço: eu coloco em `js/pergunte.js` (`PORTEIRO`), e o botão **Perguntar** aparece no destaque e no destaque do caderno.
