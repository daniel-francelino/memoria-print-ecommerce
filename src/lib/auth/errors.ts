// The database raises error codes; the UI text is Portuguese.
const messages: Record<string, string> = {
  cannot_change_own_access: "Não pode alterar o seu próprio estado ou perfil.",
  last_admin_required: "Tem de existir pelo menos um administrador ativo.",
  not_allowed: "Não tem permissão para esta alteração.",
  role_not_assignable: "Não pode atribuir este perfil.",
  system_role_protected: "O perfil de administração é protegido e não pode ser alterado.",
  role_in_use: "Este perfil ainda está atribuído a utilizadores. Mude-lhes o perfil primeiro.",
  admin_only_action: "Esta ação é exclusiva da administração.",
  missing_required_action:
    "Algumas ações exigem outras (por exemplo, para criar é preciso também poder ver).",
  role_not_found: "Perfil não encontrado.",
  forbidden: "Sem permissões para esta ação.",
};

export const dbErrorMessage = (raw: string, fallback = "Não foi possível guardar a alteração.") => {
  const code = Object.keys(messages).find((key) => raw.includes(key));
  return code ? (messages[code] ?? fallback) : fallback;
};
