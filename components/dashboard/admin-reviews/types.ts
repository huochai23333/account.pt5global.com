export type ReviewTab = "profile" | "privacy" | "media";
// 团队申请有独立的审批记录和回执，不能派发到原有的资料审核动作。
export type ReviewSection = ReviewTab | "teams";

export type BusyAction = "approve" | "reject";
