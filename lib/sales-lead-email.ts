// 抓取来源可能把图标文件、示例地址或监控端点误识别为邮箱。
// 仅限制使用，不覆盖原始资料，也不根据公司名或政府、平台域名猜测归属。
const assetDomain = /^\d+x?(?:-\d+(?:x\d+)?)*\.(?:png|jpe?g|webp|gif|svg|css)$/i;
const exampleDomain = /(?:^|\.)example\.(?:com|org|net)$/i;
const sentryIngest = /^o\d+\.ingest(?:\.[a-z]{2})?\.sentry\.io$/i;
const sentryKey = /^[0-9a-f]{32}@(?:sentry\.io|relay-[a-z0-9-]+\.sentry\.insops\.net)$/i;

// Verified public portal help desks, scoped to sales lead shortcuts only.
const portalDesks = new Set(["joblink@maine.gov", "labor.vjl@vermont.gov", "dershelpdesk@azdes.gov"]);

export function isLeadPortalDesk(value: string) {
  return portalDesks.has(value.trim().toLowerCase());
}

export function usableLeadEmail(value: string | null | undefined): string | null {
  const email = value?.trim();
  if (!email || !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(email)) return null;
  const domain = email.split("@")[1];
  if (!domain.includes(".") || /^[.-]|[.-]$|\.[.-]|-\.|[/?#]/.test(domain)) return null;
  if (assetDomain.test(domain) || exampleDomain.test(domain) || sentryIngest.test(domain) || sentryKey.test(email) || isLeadPortalDesk(email)) return null;
  return email;
}
