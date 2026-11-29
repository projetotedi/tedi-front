import { useState } from "react";

import type { MenuGroupId, MenuItem } from "@shared/lib/menu";

/** Só o grupo do item da página atual; nenhum fora do menu (ex.: /profile). */
function routeGroups(activeItem: MenuItem | null): MenuGroupId[] {
  return activeItem === null ? [] : [activeItem.group];
}

/**
 * Grupos abertos do menu lateral. Só o grupo da página atual fica aberto: ele vem aberto ao montar
 * (inclusive quando a pessoa chega pela URL) e, a cada navegação (o `pathname` mudou), a lista volta
 * a ser só ele, e os outros fecham. O que a pessoa abre ou fecha à mão vale até a próxima navegação
 * e não é guardado: a sidebar montada de novo, como a do Drawer ao abrir, começa também só com o
 * grupo da página. Mudar só a busca da URL (filtros, página da lista) não é navegação.
 */
export function useExpandedMenuGroups(
  activeItem: MenuItem | null,
  pathname: string,
): {
  expandedGroups: MenuGroupId[];
  setExpandedGroups: (groups: MenuGroupId[]) => void;
} {
  const [expandedGroups, setExpandedGroups] = useState<MenuGroupId[]>(() =>
    routeGroups(activeItem),
  );
  const [lastPathname, setLastPathname] = useState(pathname);

  // Ajuste de estado durante a renderização (sem useEffect): evita um quadro com os grupos antigos.
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    setExpandedGroups(routeGroups(activeItem));
  }

  return { expandedGroups, setExpandedGroups };
}
