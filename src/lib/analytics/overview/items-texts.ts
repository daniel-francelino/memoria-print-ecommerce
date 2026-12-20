import { SMALL_CELL_LIMIT, SMALL_CELL_TEXT } from "./cells";
import { EXIT_NOTE, ITEMS_NOTE, WEAK_NOTE, WORKS_NOTE } from "./analytics-texts";

export const ITEMS_BOT_ALERT_TITLE = "Quase só robôs leem os produtos.";
export const itemsBotAlertBodyOf = (items: string) => `Humanos viram apenas ${items} itens.`;
export const ITEMS_BOT_ALERT_LINK = "Ver rastreadores →";

export const ITEMS_TAB_PRODUCTS = "Produtos";
export const ITEMS_TAB_COLLECTIONS = "Coleções";
export const ITEMS_SEARCH_PRODUCTS = "Buscar produto";
export const ITEMS_SEARCH_COLLECTIONS = "Buscar coleção";
export const ITEMS_TABLE_SUBTITLE = "Ordenado por visualizações de humanos";
export const ITEMS_PRODUCT_COUNT_LABEL = "Produto mais visto";
export const ITEMS_NO_VOLUME_TITLE = "Ainda sem volume";
export const ITEMS_WORKS_EMPTY =
  "Nenhum produto teve visualizações de pessoas suficientes para entrar no ranking. Quando a loja ganhar visitas, ele aparece sozinho.";
export const ITEMS_WEAK_EMPTY =
  "Aparece aqui quando houver produtos com visualizações suficientes para comparar.";
export const ITEMS_RANKING_EMPTY_TITLE = "Sem itens para mostrar";
export const ITEMS_RANKING_EMPTY_TEXT = "Nenhum produto entrou neste ranking no período.";
export const ITEMS_PRODUCTS_EMPTY_TITLE = "Nenhum produto visto ainda";
export const ITEMS_PRODUCTS_EMPTY_TEXT =
  "Quando alguém abrir um print da loja, ele entra aqui com as visualizações.";
export const ITEMS_COLLECTIONS_EMPTY_TITLE = "Nenhuma coleção vista ainda";
export const ITEMS_COLLECTIONS_EMPTY_TEXT =
  "Quando alguém abrir uma coleção, ela entra aqui com as visualizações.";
export const ITEMS_WORKS_SUBTITLE = "Produtos com mais sacola por visualização";
export const ITEMS_WEAK_SUBTITLE = "Produtos vistos que quase não vão para a sacola";

export const ITEMS_NOTE_SHORT = `Contagens agregadas, não coortes. Células abaixo de ${SMALL_CELL_LIMIT} aparecem como “${SMALL_CELL_TEXT}”. Coleções só têm visualizações.`;
export const ITEMS_ROW_COUNT_LABEL = "Produtos e coleções";
export const ITEMS_SHORT_VIEWS = "Visual. (humanos)";
export const ITEMS_SHORT_BOT_VIEWS = "Visual. (robôs)";
export const ITEMS_SHORT_BAG_RATE = "Sacola / visual.";
export const ITEMS_SHORT_FLAGS = "Aviso";
export const ITEMS_ABOUT_NOTES: readonly string[] = [ITEMS_NOTE, EXIT_NOTE, WORKS_NOTE, WEAK_NOTE];
export const ITEMS_WORKS_SUBTITLE_TIP = "Critério do ranking";

export const COL_KEY_VIEWS = "views";
export const COL_KEY_BOT_VIEWS = "botViews";
export const COL_KEY_BAG = "bag";
export const COL_KEY_BAG_RATE = "bagRate";
export const COL_KEY_STARTED = "started";
export const COL_KEY_PAID = "paid";
export const COL_KEY_EXIT = "exit";
export const COL_KEY_FLAGS = "flags";

export const itemsProgressText = (value: number, max: number) => `${value} de ${max}`;
