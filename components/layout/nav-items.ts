import { MessageCircle, BarChart3, LayoutDashboard, MessageSquareText, Radar, ShieldCheck, UserRound, UsersRound, type LucideIcon } from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };

/**
 * Itens do menu lateral. Cada etapa adiciona os seus itens aqui quando a página
 * correspondente estiver funcionando — não exibimos links para páginas inexistentes.
 */
export const mainNav: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/encontrar-leads", label: "Encontrar Leads", icon: Radar },
  { href: "/meus-leads", label: "Meus Leads", icon: UsersRound },
  { href: "/whatsapp", label: "WhatsApp", icon: MessageCircle },
  { href: "/mensagens", label: "Modelos de mensagem", icon: MessageSquareText },
  { href: "/relatorios", label: "Relatórios", icon: BarChart3 },
];

export const accountNav: NavItem[] = [{ href: "/perfil", label: "Meu perfil", icon: UserRound }];

/** Só aparece para administradores (a proteção real está no servidor: requireAdmin + funções restritas à service role). */
export const adminNav: NavItem[] = [{ href: "/admin", label: "Administração", icon: ShieldCheck }];
