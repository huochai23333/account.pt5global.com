/** 免扫描与扫描通过分开保存。历史草稿仅兼容当时没有扫描服务的上传记录。 */
export function outboundAttachmentStatus(upload: { scan_status: string; scan_error: string | null }) {
  if (upload.scan_status === "quarantined" && upload.scan_error === "附件扫描服务尚未配置。") {
    return "not_required";
  }
  return isAvailableAttachment(upload.scan_status) ? upload.scan_status : null;
}

export function isAvailableAttachment(status: string) {
  return status === "clean" || status === "not_required";
}
