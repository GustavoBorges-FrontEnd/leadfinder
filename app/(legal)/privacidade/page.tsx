import type { Metadata } from "next";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Política de Privacidade" };

export default function PrivacyPage() {
  return (
    <>
      <h1>Política de Privacidade</h1>
      <p className="text-sm text-muted-foreground">Última atualização: {LEGAL.updatedAt}</p>

      <p>
        Esta Política explica como {LEGAL.company} (CNPJ {LEGAL.cnpj}), controladora dos dados pessoais tratados no LeadFinder, coleta, usa e
        protege seus dados, nos termos da Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD).
      </p>

      <h2>1. Dados que tratamos</h2>
      <ul>
        <li>
          <strong>Cadastro:</strong> nome, e-mail, senha (guardada de forma criptografada pelo provedor de autenticação), e, se você informar,
          empresa, telefone e número de WhatsApp.
        </li>
        <li>
          <strong>Uso da plataforma:</strong> pesquisas feitas (segmento, região e filtros), leads salvos (identificador do Google, status,
          observações, dados de contato que você digitar), modelos de mensagem, registros de contatos e respostas, data e hora das ações.
        </li>
        <li>
          <strong>Registros técnicos e de segurança:</strong> endereço IP, navegador e data/hora de acessos e de ações sensíveis (login,
          troca de senha, exportações), guardados também para cumprir o Marco Civil da Internet.
        </li>
      </ul>
      <p>
        <strong>Não armazenamos</strong> nome, endereço, telefone, site ou avaliações dos estabelecimentos vindos do Google Maps: esses dados são
        exibidos no momento da consulta e descartados.
      </p>

      <h2>2. Para que usamos e com qual base legal</h2>
      <ul>
        <li>Criar e manter sua conta e prestar o serviço — execução de contrato (art. 7º, V).</li>
        <li>Segurança, prevenção a fraudes e controle de limites de uso — legítimo interesse (art. 7º, IX).</li>
        <li>Guarda de registros de acesso pelo prazo legal — cumprimento de obrigação legal (art. 7º, II).</li>
        <li>Comunicações sobre o serviço (avisos, mudanças nos termos) — execução de contrato e legítimo interesse.</li>
      </ul>

      <h2>3. Com quem compartilhamos</h2>
      <ul>
        <li><strong>Supabase</strong> — banco de dados e autenticação.</li>
        <li><strong>Provedor de hospedagem</strong> (ex.: Vercel) — execução do site.</li>
        <li>
          <strong>Google Maps Platform</strong> — recebe o texto das pesquisas (segmento e região) e identificadores de locais; não enviamos seus
          dados pessoais ao Google.
        </li>
        <li>Autoridades, quando exigido por lei ou ordem judicial.</li>
      </ul>
      <p>
        Alguns desses fornecedores podem processar dados fora do Brasil. Nesses casos, adotamos as salvaguardas previstas no art. 33 da LGPD.
        Não vendemos seus dados.
      </p>

      <h2>4. Dados das empresas e pessoas que você contata</h2>
      <p>
        Nos contatos de prospecção que você faz pela plataforma, <strong>você é o controlador</strong> dos dados das pessoas contatadas e o
        LeadFinder atua como ferramenta (operador) para os dados que você registra (status, observações, contatos digitados). Você deve ter base
        legal para o contato e respeitar pedidos de exclusão e de não contato. A função “Não contatar” registra esses pedidos.
      </p>

      <h2>5. Por quanto tempo guardamos</h2>
      <ul>
        <li>Dados da conta e de uso: enquanto a conta existir.</li>
        <li>Ao excluir a conta, seus dados são apagados de imediato da base ativa; cópias de segurança são sobrescritas em até [PRAZO] dias.</li>
        <li>Registros de acesso: 6 meses (Marco Civil da Internet), ou mais se houver obrigação legal ou ordem judicial.</li>
      </ul>

      <h2>6. Seus direitos</h2>
      <p>Você pode, a qualquer momento (art. 18 da LGPD):</p>
      <ul>
        <li>confirmar que tratamos seus dados e acessá-los;</li>
        <li>corrigir dados incompletos ou desatualizados (em “Meu perfil”);</li>
        <li><strong>baixar uma cópia dos seus dados</strong> (“Meu perfil › Seus dados”);</li>
        <li><strong>excluir sua conta e seus dados</strong> (“Meu perfil › Excluir conta”);</li>
        <li>pedir informações sobre compartilhamento, revogar consentimentos e se opor a tratamentos;</li>
        <li>reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</li>
      </ul>
      <p>
        Para outros pedidos, fale com o Encarregado: {LEGAL.dpoName} — {LEGAL.dpoEmail}. Respondemos em até 15 dias.
      </p>

      <h2>7. Cookies</h2>
      <p>
        Usamos apenas cookies essenciais para manter você conectado e proteger a sessão, e o armazenamento local do navegador para preferências
        (tema e rascunho de mensagem). Não usamos cookies de publicidade ou rastreamento.
      </p>

      <h2>8. Segurança</h2>
      <p>
        Aplicamos controle de acesso por usuário no banco de dados, conexões criptografadas (HTTPS), senhas com hash, chaves de integração apenas
        no servidor, limites de uso e registro de ações sensíveis. Nenhum sistema é 100% seguro; em caso de incidente relevante, avisaremos
        você e a ANPD conforme a lei.
      </p>

      <h2>9. Alterações</h2>
      <p>Esta Política pode ser atualizada. Mudanças relevantes serão comunicadas na plataforma ou por e-mail.</p>

      <h2>10. Contato</h2>
      <p>
        {LEGAL.company} — {LEGAL.address} — {LEGAL.contactEmail}
      </p>
    </>
  );
}
