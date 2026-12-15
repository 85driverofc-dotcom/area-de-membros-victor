# Checkout transparente: cartão de crédito

A integração suporta uma cobrança única por cartão, a partir do checkout próprio, através da API de produção da Asaas. A validação de segurança PCI DSS ainda não foi realizada. Não habilite a coleta de dados de cartões reais até definir e atender o escopo aplicável com a Asaas e uma avaliação especializada, conforme necessário.

## Bloqueios e teste
- CHECKOUT_DIRECT_CARD_ENABLED: ausente ou false por padrão. O endpoint de captura rejeita requisições antes de ler os dados do cartão. O formulário da prévia fica desabilitado. Habilite somente depois da validação de segurança.
- CHECKOUT_PUBLIC_ENABLED: continua separado e desabilitado. Não é necessário habilitar vendas públicas para realizar o teste interno autorizado.
- Integrações > Produção > Homologação cartão real > Consultar resultado > Abrir checkout próprio: reutiliza a cobrança de homologação de R$ 10 sem criar outra. O teste exige autenticação administrativa e autorização expressa. Uma tentativa de captura é reservada no banco antes da chamada e não é repetida automaticamente se houver timeout ou resposta inconclusiva. Consulte a Asaas antes de decidir sobre reprocessamento.
- O acesso ao curso depende da confirmação validada na API e do webhook. O teste interno aguarda o webhook real.
- O checkout comercial usa o preço do banco; reserva idempotente; o cartão não é salvo no navegador pela aplicação nem enviado ao Supabase; não registre payloads de cartão em logs, monitoramento, atendimento ou ferramentas de análise. O Worker envia os dados necessários via HTTPS à Asaas e retorna apenas campos de status permitidos.
- A página de checkout utiliza CSP que permite apenas o script incluído, sem scripts de terceiros, proteção contra framing e no-store. Se editar o script inline de public/checkout/index.html, atualize sua hash SHA-256 no Worker.

## Antes de ativar de forma definitiva
Revisar escopo PCI DSS, acesso e controle de mudanças, mecanismos contra fraude, requisitos de autenticação adicional, logs e observabilidade Cloudflare/Asaas, proteção contra scripts indevidos, vulnerabilidades, gestão de incidentes, eventos de recusa, estorno e chargeback no painel Asaas. Homologar pagamentos e falhas via dados de teste; não exponha dados reais em prints ou logs. Validar o escopo com a Asaas e/ou profissional qualificado. Não confunda testes de código com atestado de conformidade.

Referências: https://docs.asaas.com/docs/pci-dss-1 ; https://docs.asaas.com/docs/cobrancas-via-cartao-de-credito ; https://docs.asaas.com/reference/pagar-uma-cobranca-com-cartao-de-credito
