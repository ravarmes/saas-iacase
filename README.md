# VargasCode IACASE

Ferramenta de modelagem para projetos de software feitos com um agente de IA: descrição do sistema, modelo conceitual,
requisitos, regras de negócio, contextos delimitados, cronograma, casos de uso, diagrama de classes e modelo do banco.

- **No ar:** https://iacase.vargascode.com.br
- **O processo, atividade por atividade:** https://cursos.vargascode.com.br/cursos/curso-les/processo/

O projeto é um arquivo só, `docs/case/<SIGLA>-Projeto.json`, no repositório do sistema que está sendo feito. O IACASE abre
a pasta do repositório e grava nesse arquivo; o agente de IA lê e escreve no mesmo.

## Rodar aqui

```bash
npm install
npm run dev      # http://localhost:5173
npm test
npm run build
```

Cada push na `main` publica o site (`.github/workflows/deploy.yml`).

## Endereços do exemplo

`?exemplo=<tela>` abre o exemplo da biblioteca direto numa tela, para os guias do processo. É uma visita: não lê nem grava os
projetos do navegador, e o que se muda ali não é guardado. Os nomes estão em
[`src/utils/exampleLink.ts`](src/utils/exampleLink.ts), e mudar um deles quebra o link do guia.

```
https://iacase.vargascode.com.br/?exemplo=modelo-conceitual
```

`?repo=dono/repositorio` abre uma cópia do projeto que está num repositório público.

## As salas de grupo

*Colaborar em Grupo* usa um banco Supabase. Para prepará-lo, cole [`supabase/schema.sql`](supabase/schema.sql) no SQL Editor e
clique em Run. O endereço e a chave pública do banco ficam no `.env`. Sem banco, o resto da ferramenta funciona igual.
