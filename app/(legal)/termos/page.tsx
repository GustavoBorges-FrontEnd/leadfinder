import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Termos de Uso" };

export default function TermsPage() {
  return (
    <>
      <h1>Termos de Uso</h1>
      <p className="text-sm text-muted-foreground">Última atualização: {LEGAL.updatedAt}</p>

      <p>
        Estes Termos regulam o uso do LeadFinder, plataforma de prospecção de clientes oferecida por {LEGAL.company}, inscrita no CNPJ{" "}
        {LEGAL.cnpj}, com sede em {LEGAL.address} (“LeadFinder”, “nós”). Ao criar uma conta, você (“Usuário”) declara que leu e concorda com
        estes Termos e com a <Link href="/privacidade" className="text-primary underline">Política de Privacidade</Link>.
      </p>

      <h2>1. O que o LeadFinder faz</h2>
      <ul>
        <li>Permite pesquisar estabelecimentos comerciais por segmento e região, usando a Google Places API.</li>
        <li>Permite organizar empresas de interesse (“leads”), registrar status, observações e contatos.</li>
        <li>Abre conversas no WhatsApp do próprio Usuário com uma mensagem pré-preenchida, que o Usuário revisa e envia.</li>
        <li>Gera relatórios e exportações com os dados que o próprio Usuário registra.</li>
      </ul>

      <h2>2. Conta</h2>
      <ul>
        <li>Você deve informar dados verdadeiros, manter sua senha em sigilo e é responsável pelas atividades feitas na sua conta.</li>
        <li>A conta é pessoal. Avise-nos imediatamente em caso de uso não autorizado.</li>
        <li>Você pode excluir sua conta a qualquer momento em “Meu perfil”.</li>
      </ul>

      <h2>3. Planos e preço</h2>
      <p>
        No momento, o LeadFinder é oferecido gratuitamente, com limites de uso por conta e limites gerais da plataforma. Podemos criar planos
        pagos no futuro; nesse caso, você será avisado com antecedência e nada será cobrado sem a sua contratação expressa.
      </p>

      <h2>4. Uso permitido e responsabilidades do Usuário</h2>
      <p>Ao usar o LeadFinder, você se compromete a:</p>
      <ul>
        <li>
          Cumprir a Lei Geral de Proteção de Dados (Lei nº 13.709/2018). Para os contatos que você faz, você é o controlador dos dados das
          pessoas e empresas contatadas e deve ter uma base legal adequada para isso.
        </li>
        <li>Não enviar spam, mensagens em massa não solicitadas, conteúdo enganoso, ofensivo ou ilegal.</li>
        <li>
          Respeitar imediatamente quem pedir para não ser mais contatado (use a função “Não contatar”) e oferecer, nas mensagens, uma forma
          simples de recusar novos contatos.
        </li>
        <li>Cumprir os Termos de Serviço e as políticas do WhatsApp. O LeadFinder não envia mensagens automaticamente em seu nome.</li>
        <li>
          Não copiar, exportar ou armazenar fora da plataforma dados de estabelecimentos obtidos do Google Maps, conforme os termos do Google
          Maps Platform.
        </li>
        <li>Não tentar burlar limites de uso, acessar dados de outros usuários ou prejudicar o funcionamento da plataforma.</li>
      </ul>

      <h2>5. Dados de estabelecimentos</h2>
      <p>
        As informações de estabelecimentos são fornecidas pelo Google Maps e exibidas no momento da consulta, sem garantia de exatidão ou
        atualização. O LeadFinder não armazena esses dados; guarda apenas o identificador do local (Place ID) e as informações que você mesmo
        registra.
      </p>

      <h2>6. Suspensão e encerramento</h2>
      <p>
        Podemos suspender ou bloquear contas que violem estes Termos, a lei ou políticas de terceiros integrados (Google, WhatsApp), ou que
        coloquem em risco a plataforma ou outros usuários. Sempre que possível, avisaremos o motivo.
      </p>

      <h2>7. Disponibilidade e limitação de responsabilidade</h2>
      <ul>
        <li>
          Trabalhamos para manter o serviço disponível, mas ele pode ter interrupções, limites de uso ou mudanças, inclusive por causa de
          serviços de terceiros.
        </li>
        <li>
          O LeadFinder é uma ferramenta de apoio. Resultados comerciais dependem do uso que você faz dela. Não nos responsabilizamos pelo
          conteúdo das mensagens que você envia nem por bloqueios aplicados por terceiros ao seu número ou conta.
        </li>
        <li>Nada nestes Termos limita direitos garantidos pelo Código de Defesa do Consumidor, quando aplicável.</li>
      </ul>

      <h2>8. Propriedade intelectual</h2>
      <p>
        A marca, o software e o layout do LeadFinder pertencem a {LEGAL.company}. Os dados e textos que você cadastra continuam sendo seus.
      </p>

      <h2>9. Alterações</h2>
      <p>
        Podemos atualizar estes Termos. Mudanças relevantes serão comunicadas na plataforma ou por e-mail. O uso após a atualização significa
        concordância com a nova versão.
      </p>

      <h2>10. Contato e foro</h2>
      <p>
        Dúvidas: {LEGAL.contactEmail}. Fica eleito o foro da comarca de {LEGAL.city}, ressalvado o direito do consumidor de propor ação no seu
        domicílio.
      </p>
    </>
  );
}
