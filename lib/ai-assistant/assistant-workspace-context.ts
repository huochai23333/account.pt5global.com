import { getDefaultWorkspaceBasePath, type AppRole } from "@/lib/auth-routing";
import {
  getWorkspaceConfigByBasePath,
  getWorkspaceConfigForPathname,
  type WorkspaceBusinessKey,
  type WorkspaceNavItem,
  type WorkspaceNavLabelKey,
  type WorkspacePageVariants,
  type WorkspaceRouteConfig,
} from "@/lib/workspace-config";
import { getWorkspaceBusinessModule } from "@/lib/workspace-business-modules";
import { isWholesaleSalesRole } from "@/lib/sales-staff-roles";

const ROLE_LABELS = {
  administrator: "管理员",
  client: "客户",
  finance: "财务",
  manager: "业务组长",
  operator: "运营",
  salesman: "业务员",
} as const satisfies Record<AppRole, string>;

const NAV_LABELS = {
  documents: "资料库",
  accounts: "账号管理",
  announcements: "公告管理",
  businessSettings: "业务设置",
  companyTemplates: "公司模板",
  companyExpenses: "公司费用",
  commission: "佣金",
  creditFacility: "授信额度",
  customerInventoryOrders: "库存订单",
  customers: "客户管理",
  exchangeRates: "汇率",
  home: "首页",
  wholesaleCommission: "提成与佣金",
  logistics: "物流管理",
  mail: "邮件工作台",
  my: "我的",
  salesLeads: "线索",
  orders: "订单",
  people: "人员管理",
  records: "操作记录",
  referrals: "推荐树",
  reviews: "审核",
  settlementReleases: "结汇发布",
  settings: "系统设置",
  tasks: "任务",
  team: "团队管理",
  vip: "VIP管理",
  wholesaleOrders: "批发订单",
} as const satisfies Record<WorkspaceNavLabelKey, string>;

const NAV_ENTRY_DESCRIPTIONS = {
  documents: "按当前权限查看和管理员工、客户的资料文件夹",
  accounts: "管理系统登录账号、身份、状态和城市",
  announcements: "发布和管理系统公告",
  businessSettings: "维护当前业务内的价格、佣金和相关规则",
  companyTemplates: "打开公司发布的互动模板和配套使用指南",
  companyExpenses: "管理公司费用及员工报销",
  commission: "查看或处理订单佣金与任务奖励",
  creditFacility: "按当前权限查看客户授信额度、申请进度、用信、延期与还款记录",
  customerInventoryOrders: "查看库存订单、商品明细和 Order List，客户可按单申请用信",
  customers: "按当前业务查看和维护客户资料、客户标记或客户归属",
  exchangeRates: "查看币种汇率和历史记录；管理员还可以维护汇率和获取设置",
  home: "查看问候、公告和当前提醒，已启用的内部账号还可以查看美元、欧元兑人民币的最新报价",
  wholesaleCommission: "在同一页面查看有权访问的业务员提成及结算状态、客户推荐佣金；客户只查看推荐佣金",
  logistics: "查看店小秘物流永久档案、店铺历史归属、缺失运费和分币种运费汇总",
  mail: "处理本人负责的客户邮件；管理员还可以分配会话、维护人员设置和查看运行状态",
  my: "从头像进入个人资料、邀请码和账号入口",
  salesLeads: "从大厅认领潜在客户、记录联系结果并在期限内持续跟进",
  orders: "查看或处理当前账号可见的订单",
  people: "按当前业务查看业务人员或承接账号资料",
  records: "查看重要处理动作的留痕",
  referrals: "按当前可见业务板块查看推荐关系和邀请码线索",
  reviews: "处理资料、媒体和团队成员变动申请",
  settlementReleases: "发布和认领批发客户结汇收款，并匹配到对应订单",
  settings: "维护汇率、线索领取上限和已授权的批发业务参数",
  tasks: "查看、领取、提交或管理任务",
  team: "查看批发业务团队、业务组长和成员",
  vip: "在对应业务内处理VIP申请、收款确认、充值记录和有效期调整",
  wholesaleOrders: "管理批发订单总额、费用、毛利和订单月份，客户可按单申请用信",
} as const satisfies Record<WorkspaceNavLabelKey, string>;

const BUSINESS_LABELS = {
  wholesale: "批发业务",
} as const satisfies Record<WorkspaceBusinessKey, string>;

const SYSTEM_UPDATE_GUIDES = [
  "当前工作台开放批发业务，使用独立的客户、订单、物流、提成和推荐功能。",
  "业务组长能和业务员一样办理个人销售业务，并在团队管理中查看负责的团队。个人提成仅展示本人收益。",
  "管理员可以通过操作记录核对账号调整和资料审核等重要处理动作。",
  "个人照片上传后的图片初审只是辅助检查，是否通过以审核结果和页面提示为准。",
  "注册或邀请码遇到问题时，引导用户确认推荐人发送的完整邀请码、返回登录，或联系管理员查看，不要把它说成系统故障。",
] as const;

type AssistantWorkspaceContext = {
  currentPageGuide: string;
  roleGuide: string;
  roleLabel: string;
  systemGuide: string;
};

export function buildAssistantWorkspaceContext({
  pathname,
  role,
}: {
  pathname: string;
  role: AppRole | null;
}): AssistantWorkspaceContext {
  const roleConfig = getRoleWorkspaceConfig(role);
  const currentPageConfig = getWorkspaceConfigForPathname(pathname);
  const roleLabel = role ? ROLE_LABELS[role] : "未确认";

  return {
    currentPageGuide: buildCurrentPageGuide(pathname, currentPageConfig),
    roleGuide: roleConfig
      ? buildRoleGuide(roleConfig)
      : "当前账号角色暂未确认，只能回答通用工作台问题。",
    roleLabel,
    systemGuide: buildSystemGuide(roleConfig),
  };
}

function getRoleWorkspaceConfig(role: AppRole | null) {
  if (!role) {
    return null;
  }

  return getWorkspaceConfigByBasePath(getDefaultWorkspaceBasePath(role));
}

function buildRoleGuide(config: WorkspaceRouteConfig) {
  const entries = [
    ...config.globalNavItems.map((item) => buildNavEntryGuide(config, item)),
    ...config.navGroups.flatMap((group) =>
      group.navItems.map(
        (item) =>
          `${BUSINESS_LABELS[group.business]} / ${buildNavEntryGuide(config, item)}`,
      ),
    ),
  ];
  const profileEntry = `${NAV_LABELS.my}：${NAV_ENTRY_DESCRIPTIONS.my}`;

  return `${ROLE_LABELS[config.authRole]}可使用：${[...entries, profileEntry].join("；")}。`;
}

function buildNavEntryGuide(
  config: WorkspaceRouteConfig,
  item: WorkspaceNavItem,
) {
  return `${NAV_LABELS[item.labelKey]}：${getNavEntryDescription(config, item)}`;
}

function getNavEntryDescription(
  config: WorkspaceRouteConfig,
  item: WorkspaceNavItem,
) {
  if (item.segment === "credit" && config.authRole === "client") {
    return "申请授信，查看自己的可用额度、用信和还款记录，或申请延期。用信请在批发订单或库存订单中选单申请";
  }

  if (item.segment === "team") {
    return config.authRole === "administrator"
      ? "管理团队和组长，查看成员业务明细并调整归属。组长提交的成员变动申请在审核中心处理"
      : "查看本人负责的团队和成员业务明细，申请添加、移除或调动成员，待管理员审核后生效";
  }

  if (isWholesaleSalesRole(config.authRole) && item.segment === "commission") {
    return "核对本人业务员提成和可见的客户推荐佣金，提成结算由管理员处理";
  }

  if (isWholesaleSalesRole(config.authRole) && item.segment === "orders") {
    return isWholesaleBusinessNavItem(item)
      ? NAV_ENTRY_DESCRIPTIONS.wholesaleOrders
      : "按当前账号可见范围处理订单；如果页面没有该入口，以当前工作台实际显示为准";
  }

  if (isWholesaleSalesRole(config.authRole) && item.segment === "customers") {
    return "按当前账号可见业务范围查看客户；如果页面没有该入口，以当前工作台实际显示为准";
  }

  return NAV_ENTRY_DESCRIPTIONS[item.labelKey];
}

function isWholesaleBusinessNavItem(item: WorkspaceNavItem) {
  if (!item.business) {
    return false;
  }

  return getWorkspaceBusinessModule(item.business)?.pageEntry === "wholesale";
}

function buildCurrentPageGuide(
  pathname: string,
  currentPageConfig: WorkspaceRouteConfig | null,
) {
  if (!pathname || pathname === "/") {
    return "当前页面未确认，回答时优先按当前角色可用入口引导。";
  }

  if (!currentPageConfig) {
    return "当前页面不属于工作台页面，不要据此推断业务数据。";
  }

  const section = pathname
    .replace(`${currentPageConfig.basePath}/`, "")
    .split("/")
    .filter(Boolean);
  const globalSection = section[0] ?? "";
  const business = section[0] ?? "";
  const businessSection = section[1] ?? "";
  const navItem = findWorkspaceNavItem(
    currentPageConfig,
    business,
    businessSection,
  );
  const globalNavItem = currentPageConfig.globalNavItems.find(
    (item) => item.segment === globalSection,
  );

  if (globalSection === "my") {
    return `${ROLE_LABELS[currentPageConfig.authRole]}当前在“我的”页面，只能说明个人资料、邀请码和账号入口相关操作。`;
  }

  if (globalNavItem) {
    return `${ROLE_LABELS[currentPageConfig.authRole]}当前在“${NAV_LABELS[globalNavItem.labelKey]}”页面，主要用途是${getNavEntryDescription(currentPageConfig, globalNavItem)}。`;
  }

  if (!navItem) {
    return `${ROLE_LABELS[currentPageConfig.authRole]}当前页面没有明确匹配到左侧入口，不要据此扩展功能。`;
  }

  const description = getNavEntryDescription(currentPageConfig, navItem);

  return `${ROLE_LABELS[currentPageConfig.authRole]}当前在“${NAV_LABELS[navItem.labelKey]}”页面，主要用途是${description}。`;
}

function findWorkspaceNavItem(
  config: WorkspaceRouteConfig,
  business: string,
  section: string,
) {
  return config.navGroups
    .find((group) => group.business === business)
    ?.navItems.find((item) => item.segment === section);
}

function buildSystemGuide(config: WorkspaceRouteConfig | null) {
  const pageVariantGuide = config
    ? buildPageVariantGuide(config.pageVariants)
    : "角色未确认时，不要承诺任何专属入口。";

  return [pageVariantGuide, ...SYSTEM_UPDATE_GUIDES].join("\n- ");
}

function buildPageVariantGuide(pageVariants: WorkspacePageVariants) {
  const roleNotes = [
    pageVariants.orders ? getOrdersGuide(pageVariants.orders) : null,
    pageVariants.customers ? getCustomersGuide(pageVariants.customers) : null,
    pageVariants.people ? getPeopleGuide(pageVariants.people) : null,
    pageVariants.vip ? getVipGuide(pageVariants.vip) : null,
    pageVariants.tasks ? getTasksGuide(pageVariants.tasks) : null,
    pageVariants.commission
      ? getCommissionGuide(pageVariants.commission)
      : null,
    pageVariants.settings
      ? "管理员在“系统设置”中维护汇率和线索领取上限，有批发权限时还可在“业务设置”标签中维护佣金与奖励规则。其他内部账号只能查看汇率。"
      : null,
    pageVariants.companyExpenses
      ? "管理员和财务在公司费用中为自己或其他员工登记报销，按员工和周期核对后确认。"
      : null,
    pageVariants.records ? "操作记录只用于管理员核对重要处理动作。" : null,
    pageVariants.reviews ? "审核中心由管理员处理资料、媒体和团队成员变动申请。" : null,
  ].filter(Boolean);

  if (roleNotes.length === 0) {
    return "当前角色只开放基础工作台入口，回答时不要扩展管理员或内部处理能力。";
  }

  return roleNotes.join(" ");
}

function getOrdersGuide(mode: WorkspacePageVariants["orders"]) {
  if (mode === "admin") {
    return "管理员订单页用于订单处理，汇率在系统设置中维护。";
  }

  if (mode === "salesman") {
    return "业务员订单页按当前账号可见业务范围展示订单。";
  }

  return "客户订单页用于查看自己的订单。";
}

function getPeopleGuide(mode: WorkspacePageVariants["people"]) {
  if (mode === "admin") {
    return "管理员人员管理用于查看业务人员；账号身份、状态和城市在全局账号管理中调整。";
  }

  return "人员入口按当前账号的业务范围展示业务人员或承接账号。";
}

function getCustomersGuide(mode: WorkspacePageVariants["customers"]) {
  if (mode === "admin") {
    return "管理员客户管理用于维护当前开放业务的客户资料。";
  }

  return "业务员和业务组长可以在客户管理中查看自己可跟进的客户。";
}

function getVipGuide(mode: WorkspacePageVariants["vip"]) {
  if (mode === "admin") {
    return "管理员VIP管理用于处理批发客户的开通、续费和操作记录；不要再引导到账号管理里处理VIP。";
  }

  return "业务员VIP管理用于查看批发客户VIP状态，并直接开通、续费和查看操作记录。";
}

function getTasksGuide(mode: WorkspacePageVariants["tasks"]) {
  if (mode === "admin") {
    return "管理员任务页用于发布、分派、查看领取进度、处理任务详情和任务审核。";
  }

  return "内部成员任务页用于查看可见任务、领取任务、提交成果并等待审核。";
}

function getCommissionGuide(mode: WorkspacePageVariants["commission"]) {
  if (mode === "admin") {
    return "管理员佣金页用于复核和处理订单佣金与任务奖励。";
  }

  return "业务员佣金页用于查看自己的订单佣金和任务奖励。";
}
