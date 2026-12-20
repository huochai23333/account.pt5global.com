"use client";
import { Folder, FileText, LoaderCircle } from "lucide-react";
import { InteractiveButton, Button } from "@/components/ui/button";
import { useTranslations, useFormatter } from "next-intl";
import type { SaveAsBrowser } from "./use-save-as-browser";
/** 单击只选中条目；文件夹双击或 Enter 才进入，文件列表不读取正文。 */
export function SaveAsFiles({
  browser,
  busy,
  setName,
}: {
  browser: SaveAsBrowser;
  busy: boolean;
  setName: (name: string) => void;
}) {
  const t = useTranslations("CompanyTemplates.documents");
  const library = useTranslations("Documents");
  const format = useFormatter();
  return (
    <div
      data-save-as-content
      aria-busy={browser.loading}
      className="relative flex min-h-0 min-w-0 flex-col"
    >
      {browser.loading ? (
        <div role="status" className="flex min-h-0 flex-1 items-center justify-center gap-2">
          <LoaderCircle aria-hidden className="size-5 animate-spin motion-reduce:animate-none" />
          {t("folderLoading")}
        </div>
      ) : browser.error ? (
        <div role="alert" className="p-3">
          <p>
            {t(
              `errors.${["document_forbidden", "document_name_conflict"].includes(browser.error) ? browser.error : "document_failed"}`,
            )}
          </p>
          <Button variant="outline" onClick={browser.refresh}>
            {t("retry")}
          </Button>
        </div>
      ) : !browser.folder ? (
        <p className="p-3 text-content-muted">
          {t(browser.data.folders.length ? "folderChooseArchive" : "noFolders")}
        </p>
      ) : (
        <div
          role="list"
          aria-label={t("saveAsFiles")}
          className="min-h-0 flex-1 space-y-1 overflow-y-auto"
        >
          {browser.items
            .filter((item) => "path" in item)
            .map((item) => (
              <div role="listitem" key={item.id}>
                <InteractiveButton
                  data-save-as-item={item.id}
                  aria-pressed={browser.selected === item.id}
                  disabled={busy}
                  data-selected={browser.selected === item.id}
                  title={[...item.path, item.name].join(" / ")}
                  className={`grid min-h-11 w-full min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-md px-2 py-2 text-start text-sm sm:grid-cols-[minmax(0,1fr)_80px_90px] ${browser.selected === item.id ? "bg-surface-interactive text-primary" : "hover:bg-surface-interactive"}`}
                  onClick={() => {
                    browser.setSelected(item.id);
                    if (item.kind === "template" || item.kind === "file") setName(item.name);
                  }}
                  onDoubleClick={() => {
                    if (item.kind === "folder") browser.navigate(item.id);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && item.kind === "folder") {
                      event.preventDefault();
                      browser.navigate(item.id);
                    }
                  }}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {item.kind === "folder" ? (
                      <Folder aria-hidden className="size-4 shrink-0" />
                    ) : (
                      <FileText aria-hidden className="size-4 shrink-0" />
                    )}
                    <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                      {browser.query ? [...item.path, item.name].join(" / ") : item.name}
                    </span>
                  </span>
                  <span className="hidden text-content-muted sm:block">
                    {library(`explorer.${item.kind}Type`)}
                  </span>
                  <span className="hidden text-xs text-content-muted sm:block">
                    {format.dateTime(
                      new Date(
                        item.kind === "folder"
                          ? item.folder.created_at
                          : item.kind === "file"
                            ? item.file.created_at
                            : item.document.updated_at,
                      ),
                      { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" },
                    )}
                  </span>
                </InteractiveButton>
              </div>
            ))}
          {!browser.items.length && (
            <p className="p-3 text-content-muted">
              {t(browser.query ? "folderNoResults" : "saveAsEmpty")}
            </p>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-2">
        <Button
          size="compact"
          variant="outline"
          disabled={busy || browser.loading || browser.page <= 1}
          onClick={() => browser.setPage(browser.page - 1)}
        >
          {library("previous")}
        </Button>
        <span className="text-xs text-content-muted">
          {library("pagination", { page: browser.page, total: browser.total })}
        </span>
        <Button
          size="compact"
          variant="outline"
          disabled={busy || browser.loading || browser.page * 20 >= browser.total}
          onClick={() => browser.setPage(browser.page + 1)}
        >
          {library("next")}
        </Button>
      </div>
    </div>
  );
}
