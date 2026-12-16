# Checkout próprio do curso

A oferta comercial usa Pix ou cartão de crédito à vista ou em até 12 vezes. Os dados de pagamento passam pelo Worker e seguem por HTTPS para a API da Asaas. O comprador permanece no checkout.

## Configuração e publicação

1. Em um banco novo, aplique primeiro as funções de reserva, matrícula e envio de e-mail do projeto. Depois aplique `supabase/commercial_checkout_installments.sql`. O banco de produção já recebeu as alterações em duas migrações. Não reaplique esse arquivo lá.
2. O Worker limita a oferta comercial ao domínio de produção, ao par checkout e produto em `rollout`, ao preço padrão de 9700 centavos e à ausência de oferta alternativa. A publicação exige um produto ativo, configuração concluída, credenciais válidas, envio de e-mail habilitado, conteúdo publicado disponível desde o primeiro dia e `sales_enabled=true`. Os dois produtos de homologação ficam fora das vendas públicas.
3. Em **Checkouts**, abra **Prévia comercial** para simular a escolha de Pix ou cartão sem cobrar. Em **Editar**, selecione o máximo de parcelas. O aluno paga o preço da oferta. O vendedor assume as tarifas. Salvar pausa as vendas para revisão.
4. Após conferir curso, suporte e preço, use **Publicar checkout** e **Copiar link**. **Pausar vendas** interrompe novas reservas e mantém a consulta dos pedidos existentes.
5. As opções de emergência `CHECKOUT_PUBLIC_ENABLED=false` e `CHECKOUT_DIRECT_CARD_ENABLED=false` interrompem novas vendas e cartões, respectivamente. Mesmo sem essas variáveis a publicação exige autorização explícita por checkout no banco. A variável `CHECKOUT_TEST_CARD_ENABLED=false` desativa o teste interno. O teste real de cartão de R$ 10 exige sessão administrativa e pedido fixo autorizado.

## Confirmação de pagamento

- O servidor reserva o pedido sob controle de concorrência e confere valor, método, disponibilidade e quantidade de parcelas. A reserva e a cobrança usam a mesma referência de pedido.
- Pix e cartão à vista usam `value`. Para duas parcelas ou mais o servidor envia `installmentCount` e `totalValue`. A última parcela absorve a diferença de centavos. A Asaas representa cada parcela por uma cobrança.
- A consulta por `GET /payments?installment=...` usa a permissão de leitura de cobranças. O Worker verifica grupo, cliente, referência, sequência, quantidade, soma e tarifas. Todas as parcelas precisam estar confirmadas ou recebidas. A matrícula usa o primeiro identificador e o total do pedido. A consulta, o webhook e a reconciliação convergem para a mesma operação idempotente.
- Mantenha os eventos PAYMENT_CONFIRMED, PAYMENT_RECEIVED, PAYMENT_REFUNDED, PAYMENT_CHARGEBACK_REQUESTED e PAYMENT_CHARGEBACK_DISPUTE no webhook de produção. Um reembolso ou contestação verificado no grupo revoga o acesso da compra.
- Em caso de resposta inconclusiva, consulte o pedido e os registros da Asaas antes de tentar outra compra. O processo periódico consulta uma amostra rotativa das 100 reservas pendentes mais recentes com cliente vinculado nas últimas 48 horas. Ele nunca repete a captura.
- Execute `node --test tests/commercial.test.mjs` com Node 24. Os testes usam uma API simulada. Para validar as condições da conta e o parcelamento real, confira também a transação e os eventos no ambiente da Asaas.

## Segurança

Mantenha os segredos exclusivamente no servidor. Nunca registre dados de cartão, CVV ou corpos de requisição em logs, telemetria e suporte. O checkout grava na sessão apenas um identificador e um segredo aleatório de consulta. A página restringe os scripts com CSP, bloqueia enquadramento e desativa cache. Ao alterar o script da página, atualize seu SHA-256 no Worker no mesmo commit.

A revisão do código e os testes funcionais não atestam conformidade PCI DSS. O responsável pela operação deve revisar o escopo com a Asaas ou um profissional qualificado e manter controles de acesso, antifraude, autenticação adicional quando necessária, auditoria, gestão de incidentes e proteção contra alterações de script.

[Cartões](https://docs.asaas.com/docs/cobrancas-via-cartao-de-credito) · [Parcelamento](https://docs.asaas.com/docs/criar-uma-cobranca-parcelada) · [Consulta](https://docs.asaas.com/reference/listar-cobrancas) · [PCI DSS](https://docs.asaas.com/docs/pci-dss-1)
