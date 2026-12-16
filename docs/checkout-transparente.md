# Checkout transparente: cartão de crédito

A integração suporta uma cobrança única por cartão, a partir do checkout próprio, através da API de produção da Asaas. A revisão do código não atesta conformidade PCI DSS. O titular da operação deve avaliar o escopo e manter os controles aplicáveis, inclusive para testes reais.

## Bloqueios e teste
- CHECKOUT_DIRECT_CARD_ENABLED=true habilita o cartão comercial quando o checkout público também está ativo. Ausente mantém o comercial desativado. O valor explícito false também interrompe o teste interno.
- CHECKOUT_TEST_CARD_ENABLED=false desliga o teste interno. Quando ausente, o teste exige sessão administrativa, HTTPS, credenciais, pedido fixo e cobrança pendente de R$ 10 ainda sem tentativa de captura. A prévia comercial não aceita pagamentos.
- CHECKOUT_PUBLIC_ENABLED: continua separado e desabilitado. Não é necessário habilitar vendas públicas para realizar o teste interno autorizado.
- Integrações > Produção > Homologação cartão real > Consultar resultado > Abrir checkout próprio: reutiliza a cobrança de homologação de R$ 10 sem criar outra. O teste exige autenticação administrativa e autorização expressa. Uma tentativa de captura é reservada no banco antes da chamada e não é repetida automaticamente se houver timeout ou resposta inconclusiva. Consulte a Asaas antes de decidir sobre reprocessamento.
- O acesso ao curso depende da confirmação validada na API e do webhook. O teste interno aguarda o webhook real.
- O checkout comercial usa o preço do banco; reserva idempotente; o cartão não é salvo no navegador pela aplicação nem enviado ao Supabase; não registre payloads de cartão em logs, monitoramento, atendimento ou ferramentas de análise. O Worker envia os dados necessários via HTTPS à Asaas e retorna apenas campos de status permitidos.
- A página de checkout utiliza CSP que permite apenas o script incluído, sem scripts de terceiros, proteção contra framing e no-store. Se editar o script inline de public/checkout/index.html, atualize sua hash SHA-256 no Worker.

## Antes de ativar de forma definitiva
Revisar escopo PCI DSS, acesso e controle de mudanças, mecanismos contra fraude, requisitos de autenticação adicional, logs e observabilidade Cloudflare/Asaas, proteção contra scripts indevidos, vulnerabilidades, gestão de incidentes, eventos de recusa, estorno e chargeback no painel Asaas. Homologar pagamentos e falhas via dados de teste; não exponha dados reais em prints ou logs. Validar o escopo com a Asaas e/ou profissional qualificado. Não confunda testes de código com atestado de conformidade.

Referências: https://docs.asaas.com/docs/pci-dss-1 ; https://docs.asaas.com/docs/cobrancas-via-cartao-de-credito ; https://docs.asaas.com/reference/pagar-uma-cobranca-com-cartao-de-credito
