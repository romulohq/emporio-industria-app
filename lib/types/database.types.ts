export type OrderStatus = "pending" | "in_progress" | "completed" | "cancelled";
export type OrderPriority = "low" | "medium" | "high";
export type MovementType = "entry" | "exit" | "adjustment";

export type Sector = {
  id: string;
  name: string;
  slug: string;
  unit_id: string | null;
  created_at: string;
};

export type SectorResponsible = {
  id: string;
  sector_id: string;
  role_name: string;
  person_name: string;
  active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
};

export type ProductionUnit = {
  id: string;
  name: string;
  slug: string;
  created_at: string;
};

export type DeliveryRoute = {
  id: string;
  unit_id: string;
  name: string;
  slug: string;
  /** Osório: marca da rota (pao = Empório do Pão, cafe = Empório Café); rotas do Rui não têm */
  brand: "pao" | "cafe" | null;
  created_at: string;
};

export type Store = {
  id: string;
  route_id: string;
  name: string;
  access_token: string;
  active: boolean;
  created_at: string;
};

export type StoreProductMin = {
  store_id: string;
  product_id: string;
  min_quantity: number;
  updated_at: string;
};

export type StoreStockReport = {
  id: string;
  store_id: string;
  product_id: string;
  quantity_reported: number;
  submission_id: string;
  delivery_date: string | null;
  late_for_order_id: string | null;
  late_acknowledged: boolean;
  late_without_order: boolean;
  created_at: string;
};

export type OrderSource = "manual" | "auto_route";

export type Weekday =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

export type DeliveryPeriod = "morning" | "afternoon";

export type StoreDeliveryDay = {
  store_id: string;
  weekday: Weekday;
  period: DeliveryPeriod;
  position: number;
  cook_chill: boolean;
  /** Osório: em qual carro a loja vai neste dia e a ordem dentro dele (vazio = fim da fila) */
  car: number;
  car_position: number | null;
};

export type OrderRegeneration = {
  id: string;
  sector_id: string;
  delivery_date: string;
  version_number: number;
  reason: string | null;
  triggered_by: string | null;
  created_at: string;
  snapshot: unknown;
};

export type LateReportDecisionRow = {
  id: string;
  report_id: string;
  sector_id: string;
  delivery_date: string;
  decision: "regenerated" | "kept";
  decided_by: string | null;
  decided_at: string;
};

export type ProductionOrderContribution = {
  order_id: string;
  store_id: string;
  sector_id: string;
  quantity: number;
  report_id: string | null;
  locked: boolean;
  updated_at: string;
};

export type Profile = {
  id: string;
  full_name: string | null;
  email: string | null;
  is_admin: boolean;
  /** menus do menu lateral que a pessoa pode ver (ver lib/nav/menu.ts) */
  menu_access: string[];
  created_at: string;
  updated_at: string;
};

export type UserSector = {
  user_id: string;
  sector_id: string;
  created_at: string;
};

export type Product = {
  id: string;
  sector_id: string;
  name: string;
  sku: string | null;
  unit: string;
  /** unidade usada só nos pedidos (ex.: pct); null = a unidade do produto */
  order_unit: string | null;
  /** quanto cada pacote tem, na unidade do produto (ex.: 0,35 kg); para levantamentos futuros */
  pack_quantity: number | null;
  /** preço de custo em R$ por medida (kg, und...); null = ainda não informado */
  cost_price: number | null;
  /** fábrica em que é produzido (Osório ou Rui Barbosa), editável à mão; não altera ordens de produção, que seguem o setor */
  factory_unit_id: string | null;
  current_quantity: number;
  min_quantity: number;
  units_per_box: number;
  production_group: number | null;
  responsible_id: string | null;
  is_low_stock: boolean;
  active: boolean;
  /** fora da contagem de congelados do Estoque (continua cadastrado, com histórico e pedidos) */
  hide_from_stock_count: boolean;
  /** proteína do Cook & Chill: só é pedida (e só aparece no relato da loja) nos dias de entrega com Cook & Chill */
  cook_chill: boolean;
  converted_to: "subproduct" | "raw_material" | null;
  converted_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type StockCount = {
  id: string;
  count_date: string;
  product_id: string;
  sector_id: string;
  boxes: number;
  units_per_box: number;
  stock_units: number;
  counted_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ScheduleItem = {
  id: string;
  section: "salgados" | "folheados" | "paes" | "cozinha";
  name: string;
  position: number;
  active: boolean;
  recipe_product_id: string | null;
  recipe_subproduct_id: string | null;
  /** produto do catálogo ERP que este item produz (usado em "Inserir produção") */
  erp_product_code: string | null;
  created_at: string;
};

export type ErpOrderFix = {
  unit: string;
  order_number: number;
  product_code: string;
  original_product_code: string | null;
  reason: string | null;
  created_at: string;
};

export type ManualProduction = {
  id: string;
  seq: number;
  production_date: string;
  product_code: string;
  quantity: number;
  schedule_item_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type MaterialHighlight = { count_date: string; material_id: string; color: string; updated_by: string | null; updated_at: string };

export type StockHighlight = {
  count_date: string;
  product_id: string;
  color: string;
  updated_by: string | null;
  updated_at: string;
};

export type LogisticsDriver = {
  id: string;
  name: string;
  phone: string | null;
  active: boolean;
  created_at: string;
};

export type LogisticsDriverLogin = {
  driver_id: string;
  username: string;
  password_hash: string;
  failed_attempts: number;
  locked_until: string | null;
  updated_at: string;
};

export type LogisticsSetting = { key: string; value: string };

export type LogisticsVehicle = {
  id: string;
  name: string;
  plate: string | null;
  active: boolean;
  created_at: string;
};

export type LogisticsTrip = {
  id: string;
  trip_date: string;
  /** Só nas viagens antigas, montadas por marca; as de hoje são por carro (ou extras). */
  route_id: string | null;
  /** 1 ou 2 = viagem montada a partir da aba "Todas as marcas" de Rotas; vazio (e sem route_id) = rota extra. */
  car: number | null;
  /** Nome da rota extra ou do carro. */
  name: string | null;
  driver_id: string | null;
  vehicle_id: string | null;
  /** Quando o motorista deu a partida no app (vazio = ainda não saiu). */
  started_at: string | null;
  created_at: string;
};

/** Motorista e veículo fixos de um carro. */
export type LogisticsCar = {
  car: number;
  driver_id: string | null;
  vehicle_id: string | null;
};

export type LogisticsDismissedTrip = {
  trip_date: string;
  route_id: string | null;
  car: number | null;
  dismissed_at: string;
};

export type LogisticsTripPosition = {
  id: number;
  trip_id: string;
  lat: number;
  lng: number;
  /** precisão do GPS, em metros */
  accuracy: number | null;
  recorded_at: string;
};

export type LogisticsStopStatus = "pending" | "arrived" | "done" | "skipped";

export type LogisticsStop = {
  id: string;
  trip_id: string;
  /** vazio = parada avulsa (um serviço, outro endereço...) */
  store_id: string | null;
  label: string | null;
  period: DeliveryPeriod | null;
  position: number;
  status: LogisticsStopStatus;
  arrived_at: string | null;
  done_at: string | null;
  /** onde o motorista estava no check-in e na saída (se o celular deixou) */
  arrived_lat: number | null;
  arrived_lng: number | null;
  arrived_accuracy: number | null;
  done_lat: number | null;
  done_lng: number | null;
  note: string | null;
  created_at: string;
};

export type ScheduleWeek = {
  week_start: string;
  notes: string;
  holidays: number[];
  updated_at: string;
};

export type ScheduleCell = {
  week_start: string;
  item_id: string;
  weekday: number;
  label: string;
  /** pessoas da equipe que fazem esta atividade (ids de schedule_cooks) */
  cook_ids: string[];
  updated_by: string | null;
  updated_at: string;
};

export type ScheduleCook = {
  id: string;
  section: "salgados" | "folheados" | "paes" | "cozinha";
  name: string;
  color: string;
  position: number;
  active: boolean;
  created_at: string;
};

export type Subproduct = {
  id: string;
  name: string;
  unit: string;
  active: boolean;
  created_by: string | null;
  created_at: string;
};

export type Recipe = {
  id: string;
  product_id: string | null;
  subproduct_id: string | null;
  yield_quantity: number | null;
  yield_unit: string;
  instructions: string;
  updated_by: string | null;
  updated_at: string;
};

export type HortifrutiCount = {
  count_date: string;
  raw_material_id: string;
  quantity: number;
  counted_by: string | null;
  updated_at: string;
};

export type HortifrutiMin = { raw_material_id: string; min_quantity: number; updated_at: string };

export type HortifrutiOrderItem = {
  order_date: string;
  raw_material_id: string;
  ordered_quantity: number | null;
  received_quantity: number | null;
  received_at: string | null;
  received_by: string | null;
  updated_at: string;
};

export type StockMaterial = {
  id: string;
  name: string;
  group_name: string;
  unit: string;
  min_quantity: number;
  position: number;
  active: boolean;
  raw_material_id: string | null;
  created_at: string;
};

export type StockMaterialCount = {
  count_date: string;
  material_id: string;
  quantity: number;
  counted_by: string | null;
  updated_at: string;
};

export type Supplier = {
  id: string;
  name: string;
  contact: string | null;
  phone: string | null;
  notes: string | null;
  active: boolean;
  /** prazo de entrega padrão, em dias desde o pedido (vazio: sem padrão) */
  default_lead_days: number | null;
  created_at: string;
};

export type StockMaterialSupplier = { material_id: string; supplier_id: string };

export type Formulation = {
  id: string;
  name: string;
  /** o item base é medido em kg ou em peças */
  base_unit: "kg" | "peça";
  base_raw_material_id: string | null;
  notes: string | null;
  active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type FormulationItem = {
  id: string;
  formulation_id: string;
  position: number;
  subproduct_id: string | null;
  raw_material_id: string | null;
  /** quantidade para 1 kg (ou 1 peça) do item base */
  quantity: number;
  unit: string;
};

export type PurchaseStatus = "aguardando" | "recebido" | "faltou";

export type PurchaseDraftItem = {
  material_id: string;
  hidden: boolean;
  flagged: boolean;
  supplier_id: string | null;
  quantity: number | null;
  unit: string | null;
  expected_date: string | null;
  lead_days: number;
  ordered: boolean;
  ordered_at: string | null;
  updated_at: string;
};

export type PurchaseCycle = {
  id: string;
  cycle_date: string;
  started_at: string;
  started_by: string | null;
  stock_refreshed_at: string;
  legacy: boolean;
  /** quando a compra terminou (finalizada ou destravada); vazio: em andamento, com o estoque travado */
  finished_at: string | null;
  started_by_name: string | null;
};

export type PurchaseCycleStock = { cycle_id: string; material_id: string; quantity: number; count_date: string };

export type PurchaseIncidentKind = "nao_entregue" | "faltou" | "chegou_menos";
export type PurchaseIncidentResolution = "recomprar" | "trocar_fornecedor" | "ainda_chega" | "ja_chegou" | "cancelar";

export type PurchaseIncident = {
  id: string;
  cycle_id: string | null;
  item_id: string | null;
  material_id: string | null;
  name: string;
  supplier_id: string | null;
  supplier_name: string;
  kind: PurchaseIncidentKind;
  ordered_quantity: number | null;
  received_quantity: number | null;
  unit: string | null;
  expected_date: string | null;
  days_late: number | null;
  resolution: PurchaseIncidentResolution;
  new_expected_date: string | null;
  note: string | null;
  resolved_by: string | null;
  resolved_at: string;
};

export type PurchaseBatch = { id: string; purchase_date: string; finalized_at: string; finalized_by: string | null };

export type PurchaseItem = {
  id: string;
  batch_id: string;
  material_id: string | null;
  name: string;
  supplier_id: string | null;
  supplier_name: string;
  quantity: number | null;
  /** o que tinha sido pedido antes de a quantidade ser alterada (vale quando quantity_changed_at está preenchido) */
  original_quantity: number | null;
  quantity_changed_at: string | null;
  unit: string | null;
  position: number;
  expected_date: string | null;
  status: PurchaseStatus;
  received_quantity: number | null;
  received_at: string | null;
  received_by: string | null;
  note: string | null;
  updated_at: string;
};

export type RawMaterial = {
  id: string;
  name: string;
  unit: string;
  code: string | null;
  category: "geral" | "hortifruti";
  active: boolean;
  created_by: string | null;
  created_at: string;
};

export type RecipeItem = {
  id: string;
  recipe_id: string;
  position: number;
  ingredient_name: string | null;
  subproduct_id: string | null;
  raw_material_id: string | null;
  /** outro produto usado como ingrediente (a árvore abre a ficha dele) */
  product_id: string | null;
  quantity: number;
  unit: string;
};

export type UserReminder = {
  id: string;
  user_id: string;
  text: string;
  done: boolean;
  created_at: string;
  done_at: string | null;
};

export type CalendarNote = {
  id: string;
  start_date: string;
  end_date: string;
  text: string;
  color: string;
  created_by: string | null;
  created_at: string;
};

export type ProductionOrder = {
  id: string;
  product_id: string;
  sector_id: string;
  route_id: string | null;
  delivery_date: string | null;
  generated_at: string | null;
  current_version: number;
  source: OrderSource;
  quantity: number;
  status: OrderStatus;
  priority: OrderPriority;
  notes: string | null;
  requested_by: string | null;
  assigned_to: string | null;
  completed_by: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
};

export type StockMovement = {
  id: string;
  product_id: string;
  sector_id: string;
  movement_type: MovementType;
  quantity: number;
  reason: string | null;
  production_order_id: string | null;
  created_by: string;
  created_at: string;
};

export type ErpImport = {
  id: string;
  file_name: string;
  file_path: string | null;
  unit: string | null;
  period_start: string | null;
  period_end: string | null;
  rows_total: number;
  rows_inserted: number;
  rows_updated: number;
  rows_with_warning: number;
  imported_by: string | null;
  imported_by_name: string | null;
  created_at: string;
};

export type ErpProductionOrder = {
  id: string;
  unit: string;
  order_number: number;
  product_code: string;
  erp_description: string;
  packaging: string | null;
  unit_measure: string | null;
  /** UM que o relatório do ERP trouxe (a unit_measure pode ter sido corrigida para KG) */
  erp_unit_measure: string | null;
  item_type: string | null;
  launch_date: string;
  quantity: number;
  unit_cost: number | null;
  status: string;
  excluded: boolean;
  note: string | null;
  import_id: string | null;
  created_at: string;
  updated_at: string;
};

export type ErpSector = "Pães" | "Salgados" | "Folheados" | "Cozinha";

export type ErpProductCatalogItem = {
  product_code: string;
  display_name: string;
  sector: ErpSector | null;
  group_name: string | null;
  unit_measure: string | null;
  unit_weight_kg: number | null;
  active: boolean;
  created_at: string;
  updated_at: string;
};

type Relationship = {
  foreignKeyName: string;
  columns: string[];
  isOneToOne?: boolean;
  referencedRelation: string;
  referencedColumns: string[];
};

export type Database = {
  public: {
    Tables: {
      sectors: {
        Row: Sector;
        Insert: Partial<Sector>;
        Update: Partial<Sector>;
        Relationships: Relationship[];
      };
      profiles: {
        Row: Profile;
        Insert: Partial<Profile>;
        Update: Partial<Profile>;
        Relationships: Relationship[];
      };
      user_sectors: {
        Row: UserSector;
        Insert: Partial<UserSector>;
        Update: Partial<UserSector>;
        Relationships: [
          {
            foreignKeyName: "user_sectors_sector_id_fkey";
            columns: ["sector_id"];
            isOneToOne: false;
            referencedRelation: "sectors";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: Product;
        Insert: Partial<Product>;
        Update: Partial<Product>;
        Relationships: Relationship[];
      };
      stock_counts: {
        Row: StockCount;
        Insert: Partial<StockCount>;
        Update: Partial<StockCount>;
        Relationships: Relationship[];
      };
      subproducts: {
        Row: Subproduct;
        Insert: Partial<Subproduct>;
        Update: Partial<Subproduct>;
        Relationships: Relationship[];
      };
      user_reminders: {
        Row: UserReminder;
        Insert: Partial<UserReminder>;
        Update: Partial<UserReminder>;
        Relationships: Relationship[];
      };
      calendar_notes: {
        Row: CalendarNote;
        Insert: Partial<CalendarNote>;
        Update: Partial<CalendarNote>;
        Relationships: Relationship[];
      };
      hortifruti_counts: {
        Row: HortifrutiCount;
        Insert: Partial<HortifrutiCount>;
        Update: Partial<HortifrutiCount>;
        Relationships: Relationship[];
      };
      hortifruti_mins: {
        Row: HortifrutiMin;
        Insert: Partial<HortifrutiMin>;
        Update: Partial<HortifrutiMin>;
        Relationships: Relationship[];
      };
      hortifruti_order_items: {
        Row: HortifrutiOrderItem;
        Insert: Partial<HortifrutiOrderItem>;
        Update: Partial<HortifrutiOrderItem>;
        Relationships: Relationship[];
      };
      count_notices: {
        Row: {
          id: string;
          kind: "hortifrut" | "materias" | "congelados";
          count_date: string;
          author_id: string | null;
          author_name: string;
          items: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          kind: "hortifrut" | "materias" | "congelados";
          count_date: string;
          author_id?: string | null;
          author_name: string;
          items: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: { author_name?: string; items?: number; updated_at?: string };
        Relationships: Relationship[];
      };
      count_notice_dismissals: {
        Row: { notice_id: string; user_id: string; dismissed_at: string };
        Insert: { notice_id: string; user_id: string; dismissed_at?: string };
        Update: { dismissed_at?: string };
        Relationships: Relationship[];
      };
      app_settings: {
        Row: { key: string; value: string; updated_at: string };
        Insert: { key: string; value: string; updated_at?: string };
        Update: { key?: string; value?: string; updated_at?: string };
        Relationships: Relationship[];
      };
      formulations: {
        Row: Formulation;
        Insert: Partial<Formulation>;
        Update: Partial<Formulation>;
        Relationships: Relationship[];
      };
      formulation_items: {
        Row: FormulationItem;
        Insert: Partial<FormulationItem>;
        Update: Partial<FormulationItem>;
        Relationships: Relationship[];
      };
      stock_materials: {
        Row: StockMaterial;
        Insert: Partial<StockMaterial>;
        Update: Partial<StockMaterial>;
        Relationships: Relationship[];
      };
      stock_material_counts: {
        Row: StockMaterialCount;
        Insert: Partial<StockMaterialCount>;
        Update: Partial<StockMaterialCount>;
        Relationships: Relationship[];
      };
      suppliers: {
        Row: Supplier;
        Insert: Partial<Supplier>;
        Update: Partial<Supplier>;
        Relationships: Relationship[];
      };
      stock_material_suppliers: {
        Row: StockMaterialSupplier;
        Insert: Partial<StockMaterialSupplier>;
        Update: Partial<StockMaterialSupplier>;
        Relationships: Relationship[];
      };
      purchase_draft_items: {
        Row: PurchaseDraftItem;
        Insert: Partial<PurchaseDraftItem>;
        Update: Partial<PurchaseDraftItem>;
        Relationships: Relationship[];
      };
      purchase_batches: {
        Row: PurchaseBatch;
        Insert: Partial<PurchaseBatch>;
        Update: Partial<PurchaseBatch>;
        Relationships: Relationship[];
      };
      purchase_cycles: {
        Row: PurchaseCycle;
        Insert: Partial<PurchaseCycle>;
        Update: Partial<PurchaseCycle>;
        Relationships: Relationship[];
      };
      purchase_cycle_stock: {
        Row: PurchaseCycleStock;
        Insert: Partial<PurchaseCycleStock>;
        Update: Partial<PurchaseCycleStock>;
        Relationships: Relationship[];
      };
      purchase_incidents: {
        Row: PurchaseIncident;
        Insert: Partial<PurchaseIncident>;
        Update: Partial<PurchaseIncident>;
        Relationships: Relationship[];
      };
      purchase_items: {
        Row: PurchaseItem;
        Insert: Partial<PurchaseItem>;
        Update: Partial<PurchaseItem>;
        Relationships: Relationship[];
      };
      raw_materials: {
        Row: RawMaterial;
        Insert: Partial<RawMaterial>;
        Update: Partial<RawMaterial>;
        Relationships: Relationship[];
      };
      recipes: {
        Row: Recipe;
        Insert: Partial<Recipe>;
        Update: Partial<Recipe>;
        Relationships: Relationship[];
      };
      recipe_items: {
        Row: RecipeItem;
        Insert: Partial<RecipeItem>;
        Update: Partial<RecipeItem>;
        Relationships: Relationship[];
      };
      erp_order_fixes: {
        Row: ErpOrderFix;
        Insert: Partial<ErpOrderFix>;
        Update: Partial<ErpOrderFix>;
        Relationships: Relationship[];
      };
      manual_productions: {
        Row: ManualProduction;
        Insert: Partial<ManualProduction>;
        Update: Partial<ManualProduction>;
        Relationships: Relationship[];
      };
      schedule_items: {
        Row: ScheduleItem;
        Insert: Partial<ScheduleItem>;
        Update: Partial<ScheduleItem>;
        Relationships: Relationship[];
      };
      material_highlights: {
        Row: MaterialHighlight;
        Insert: Partial<MaterialHighlight>;
        Update: Partial<MaterialHighlight>;
        Relationships: Relationship[];
      };
      stock_highlights: {
        Row: StockHighlight;
        Insert: Partial<StockHighlight>;
        Update: Partial<StockHighlight>;
        Relationships: Relationship[];
      };
      logistics_drivers: {
        Row: LogisticsDriver;
        Insert: Partial<LogisticsDriver>;
        Update: Partial<LogisticsDriver>;
        Relationships: Relationship[];
      };
      logistics_driver_logins: {
        Row: LogisticsDriverLogin;
        Insert: Partial<LogisticsDriverLogin>;
        Update: Partial<LogisticsDriverLogin>;
        Relationships: Relationship[];
      };
      logistics_settings: {
        Row: LogisticsSetting;
        Insert: Partial<LogisticsSetting>;
        Update: Partial<LogisticsSetting>;
        Relationships: Relationship[];
      };
      logistics_vehicles: {
        Row: LogisticsVehicle;
        Insert: Partial<LogisticsVehicle>;
        Update: Partial<LogisticsVehicle>;
        Relationships: Relationship[];
      };
      logistics_trips: {
        Row: LogisticsTrip;
        Insert: Partial<LogisticsTrip>;
        Update: Partial<LogisticsTrip>;
        Relationships: Relationship[];
      };
      logistics_dismissed_trips: {
        Row: LogisticsDismissedTrip;
        Insert: Partial<LogisticsDismissedTrip>;
        Update: Partial<LogisticsDismissedTrip>;
        Relationships: Relationship[];
      };
      logistics_trip_positions: {
        Row: LogisticsTripPosition;
        Insert: Partial<LogisticsTripPosition>;
        Update: Partial<LogisticsTripPosition>;
        Relationships: Relationship[];
      };
      logistics_cars: {
        Row: LogisticsCar;
        Insert: Partial<LogisticsCar>;
        Update: Partial<LogisticsCar>;
        Relationships: Relationship[];
      };
      logistics_stops: {
        Row: LogisticsStop;
        Insert: Partial<LogisticsStop>;
        Update: Partial<LogisticsStop>;
        Relationships: Relationship[];
      };
      schedule_weeks: {
        Row: ScheduleWeek;
        Insert: Partial<ScheduleWeek>;
        Update: Partial<ScheduleWeek>;
        Relationships: Relationship[];
      };
      schedule_cooks: {
        Row: ScheduleCook;
        Insert: Partial<ScheduleCook>;
        Update: Partial<ScheduleCook>;
        Relationships: Relationship[];
      };
      schedule_cells: {
        Row: ScheduleCell;
        Insert: Partial<ScheduleCell>;
        Update: Partial<ScheduleCell>;
        Relationships: Relationship[];
      };
      production_orders: {
        Row: ProductionOrder;
        Insert: Partial<ProductionOrder>;
        Update: Partial<ProductionOrder>;
        Relationships: [
          {
            foreignKeyName: "production_orders_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_movements: {
        Row: StockMovement;
        Insert: Partial<StockMovement>;
        Update: Partial<StockMovement>;
        Relationships: Relationship[];
      };
      production_units: {
        Row: ProductionUnit;
        Insert: Partial<ProductionUnit>;
        Update: Partial<ProductionUnit>;
        Relationships: Relationship[];
      };
      delivery_routes: {
        Row: DeliveryRoute;
        Insert: Partial<DeliveryRoute>;
        Update: Partial<DeliveryRoute>;
        Relationships: Relationship[];
      };
      stores: {
        Row: Store;
        Insert: Partial<Store>;
        Update: Partial<Store>;
        Relationships: Relationship[];
      };
      store_product_mins: {
        Row: StoreProductMin;
        Insert: Partial<StoreProductMin>;
        Update: Partial<StoreProductMin>;
        Relationships: Relationship[];
      };
      store_stock_reports: {
        Row: StoreStockReport;
        Insert: Partial<StoreStockReport>;
        Update: Partial<StoreStockReport>;
        Relationships: Relationship[];
      };
      production_order_contributions: {
        Row: ProductionOrderContribution;
        Insert: Partial<ProductionOrderContribution>;
        Update: Partial<ProductionOrderContribution>;
        Relationships: Relationship[];
      };
      store_delivery_days: {
        Row: StoreDeliveryDay;
        Insert: Partial<StoreDeliveryDay>;
        Update: Partial<StoreDeliveryDay>;
        Relationships: Relationship[];
      };
      sector_responsibles: {
        Row: SectorResponsible;
        Insert: Partial<SectorResponsible>;
        Update: Partial<SectorResponsible>;
        Relationships: Relationship[];
      };
      order_regenerations: {
        Row: OrderRegeneration;
        Insert: Partial<OrderRegeneration>;
        Update: Partial<OrderRegeneration>;
        Relationships: Relationship[];
      };
      late_report_decisions: {
        Row: LateReportDecisionRow;
        Insert: Partial<LateReportDecisionRow>;
        Update: Partial<LateReportDecisionRow>;
        Relationships: Relationship[];
      };
      erp_imports: {
        Row: ErpImport;
        Insert: Partial<ErpImport>;
        Update: Partial<ErpImport>;
        Relationships: Relationship[];
      };
      erp_production_orders: {
        Row: ErpProductionOrder;
        Insert: Partial<ErpProductionOrder>;
        Update: Partial<ErpProductionOrder>;
        Relationships: Relationship[];
      };
      erp_product_catalog: {
        Row: ErpProductCatalogItem;
        Insert: Partial<ErpProductCatalogItem>;
        Update: Partial<ErpProductCatalogItem>;
        Relationships: Relationship[];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
  };
};
