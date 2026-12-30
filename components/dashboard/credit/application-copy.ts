import { useLocale } from "next-intl";

const copy = {
  heading: ["授信开通与协议", "Credit applications and agreements"],
  preparing: ["授信协议正在更新，暂未开放签署。", "The credit agreement is being updated. Signing is temporarily unavailable."],
  draft: ["授信协议尚未发布。请先补全公司编号和注册地址。", "The agreement is unpublished. The company number and registered office are missing."],
  apply: ["申请开通授信", "Apply for credit"],
  empty: ["暂无开通申请。", "No applications yet."],
  applicant: [
    "由企业或店铺所有人亲自填写资料并签署个人担保。每笔订单使用授信时需单独申请。",
    "The business owner applies and signs the personal guarantee. Each order requires separate approval to use credit.",
  ],
  lines: ["申请类型", "Requested credit lines"],
  select: [
    "请选择要申请的授信类型。每类在任意连续 12 个月内最多申请两次。",
    "Select one or more lines. Each line allows two applications in any 12-month period.",
  ],
  starter: ["起步授信", "Starter Credit"],
  stock: ["库存授信", "Inventory Credit"],
  earned: ["累计授信", "Cumulative Credit"],
  starterHint: [
    "开通后最高 200 美元，审批时核实已接入 PT5 的店铺。",
    "Up to USD 200. PT5 verifies the connected store during review.",
  ],
  stockHint: [
    "仅限库存订单，使用时至少自付 50%。",
    "Inventory orders only. Pay at least 50% upfront when using this line.",
  ],
  earnedHint: [
    "普通批发订单整单结汇、库存订单全额付清后，按合格金额累计 5%。",
    "Earn 5% on eligible wholesale orders once fully settled and on inventory orders once paid in full.",
  ],
  threshold: [
    "起步授信至少需要一笔超过 200 美元的合格订单。普通批发订单须整单结汇，库存订单须全额付清。",
    "Starter Credit requires a wholesale order settled in full or an inventory order paid in full, worth more than USD 200.",
  ],
  frequency: [
    "本类近 12 个月已申请两次。",
    "Two applications in the last 12 months.",
  ],
  active: ["已开通", "Active"],
  pending: ["待审批", "Pending review"],
  approved: ["已批准", "Approved"],
  partial: ["部分批准", "Partially approved"],
  rejected: ["已拒绝", "Declined"],
  customer_name: ["客户名称", "Customer name"],
  account: ["账户编号", "Account ID"],
  business_address: ["客户注册地址", "Registered business address"],
  full_name: ["姓名", "Name"],
  id_number: ["护照或身份证件号码", "Passport or government ID number"],
  birth_date: ["出生日期", "Date of birth"],
  age: ["申请人须年满 18 周岁。", "You must be at least 18 years old."],
  address: ["居住地址", "Residential address"],
  email: ["电子邮箱", "Email address"],
  phone: ["电话 / WhatsApp", "Phone / WhatsApp"],
  relationship: ["与客户的关系", "Relationship to the customer"],
  owner: ["所有人", "Owner"],
  founder: ["创始人", "Founder"],
  ownership: ["持股比例（%）", "Ownership (%)"],
  proof_date: ["住址证明开具日期", "Proof of address issue date"],
  ownerTitle: ["申请人及个人担保资料", "Applicant and personal guarantee"],
  attachments: ["证明材料", "Supporting documents"],
  evidenceHint: [
    "上传护照或政府签发的身份证件，以及近 3 个月的住址证明。每份不超过 10 MB，支持 JPG、PNG、WebP 和 PDF。",
    "Upload a passport or government ID and proof of address issued within the last three months. JPG, PNG, WebP or PDF, up to 10 MB each.",
  ],
  identity: ["身份证件", "Identity document"],
  proof: ["住址证明", "Proof of address"],
  agreement: ["授信协议", "Credit Facility Agreement"],
  start: ["协议开头", "Start"],
  personal: ["个人担保", "Personal guarantee"],
  notes: ["系统适用说明", "System notes"],
  terms: [
    "我已阅读、理解并同意授信协议及系统适用说明，同意以电子方式签署。",
    "I have read, understood and agree to the Credit Facility Agreement and system notes, and consent to signing electronically.",
  ],
  guarantee: [
    "我是客户的所有人或创始人，确认资料真实、完整、准确，同意核验，并按协议 D 部分和附件 1 提供个人担保。我会在资料变更后 5 个工作日内通知 PT5。",
    "I am the owner or founder. My information is true, complete and accurate. I consent to verification and give the personal guarantee in Part D and Annex 1. I will notify PT5 of any changes within five business days.",
  ],
  signature: ["本人手写签名", "Handwritten signature"],
  sign: [
    "请用手指、手写笔或鼠标签名。修改申请资料后须重新签名。",
    "Sign with a finger, stylus or mouse. If you edit the application, sign again.",
  ],
  clear: ["重签", "Clear signature"],
  submit: ["签署并提交", "Sign and submit"],
  invalid: [
    "请补全资料，选择授信类型，确认两项声明并手写签名。",
    "Complete all details, select a credit line, accept both declarations and sign.",
  ],
  invalidFiles: [
    "请检查两份证明材料的格式、大小和内容后重新上传。",
    "Check the size, format and contents of both documents and upload again.",
  ],
  submitError: [
    "未能确认申请结果，请刷新查看申请记录后再试。",
    "Could not confirm submission. Refresh the application history before retrying.",
  ],
  review: ["审核申请", "Review application"],
  view: ["查看签署资料", "View signed documents"],
  readError: [
    "未能读取资料，请检查权限或稍后重试。",
    "Unable to access the documents. Check your permissions or try again.",
  ],
  loading: ["正在读取签署资料…", "Loading signed documents…"],
  download: ["下载签署协议 PDF", "Download signed PDF"],
  original: ["下载原件", "Download originals"],
  signedAt: ["签署时间", "Signed at"],
  signed: ["已确认", "Accepted"],
  unsigned: ["未确认", "Not accepted"],
  record: ["申请编号", "Application ID"],
  store: ["已核实接入 PT5 的店铺名称或网址", "Verified PT5 store name or URL"],
  storeHint: [
    "批准起步授信前，请人工核实店铺已接入 PT5 并填写店铺信息。",
    "Before approving Starter Credit, verify the store is connected to PT5 and enter its details.",
  ],
  approveLines: ["批准以下授信类型", "Credit lines to approve"],
  reason: ["内部审核备注", "Internal review note"],
  decide: ["批准所选类型", "Approve selected lines"],
  decline: ["拒绝本次申请", "Decline application"],
  confirmDecline: ["确认拒绝全部申请类型", "Confirm decline of all lines"],
  back: ["返回", "Back"],
  verifiedAt: ["审核时间", "Reviewed at"],
} as const;

export type CopyKey = keyof typeof copy;
export type ApplicationText = (key: CopyKey) => string;

export function useApplicationText(): ApplicationText {
  const lang = useLocale().startsWith("zh") ? 0 : 1;
  return (key) => copy[key][lang];
}
