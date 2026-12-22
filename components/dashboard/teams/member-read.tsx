import { LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { Button } from "@/components/ui/button";
import { teamErrorKey } from "@/lib/wholesale-team-client";

type ReadFailure = { error: ReturnType<typeof teamErrorKey> };
const ParentReadFailure = createContext<((failure: ReadFailure) => void) | null>(null);

/** 父组件按人员、日期或线索编号设置 key。离开当前条目后，旧请求不能填回新条目。 */
export function MemberRead<T>({
  load,
  children,
  refreshOnFocus = false,
}: {
  load: () => Promise<T>;
  children: (value: T) => ReactNode;
  refreshOnFocus?: boolean;
}) {
  const t = useTranslations("Teams.member");
  const errors = useTranslations("Teams.errors");
  const reportToParent = useContext(ParentReadFailure);
  const [result, setResult] = useState<{ data: T } | ReadFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const revision = useRef(0);
  const rejectNested = useCallback((failure: ReadFailure) => {
    revision.current += 1;
    setResult(failure);
  }, []);

  useEffect(() => {
    let current = true;
    let inFlight = false;
    async function read() {
      if (inFlight) return;
      inFlight = true;
      const started = revision.current;
      try {
        const data = await load();
        if (current && started === revision.current) setResult({ data });
      } catch (error) {
        if (!current || started !== revision.current) return;
        const failure = { error: teamErrorKey(error) };
        // 嵌套线索查到团队权限已撤回时，连同旧的财务明细一起移除。单条线索到期仅影响该条。
        if (failure.error === "team_forbidden") reportToParent?.(failure);
        setResult(failure);
      } finally {
        inFlight = false;
      }
    }
    queueMicrotask(() => {
      if (current) void read();
    });
    if (refreshOnFocus) window.addEventListener("focus", read);
    return () => {
      current = false;
      if (refreshOnFocus) window.removeEventListener("focus", read);
    };
  }, [attempt, load, refreshOnFocus, reportToParent]);

  if (!result) {
    return (
      <p className="flex items-center gap-2 py-4 text-sm text-content-muted" role="status">
        <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
        {t("loading")}
      </p>
    );
  }
  if ("error" in result) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-status-danger" role="alert">
          {errors(result.error)}
        </p>
        <Button
          onClick={() => {
            setResult(null);
            setAttempt((value) => value + 1);
          }}
          size="compact"
          type="button"
          variant="outline"
        >
          {t("retry")}
        </Button>
      </div>
    );
  }
  return (
    <ParentReadFailure.Provider value={rejectNested}>
      {children(result.data)}
    </ParentReadFailure.Provider>
  );
}
