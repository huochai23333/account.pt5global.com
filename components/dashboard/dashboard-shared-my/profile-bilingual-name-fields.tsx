import { Field, Input } from "@/components/ui/form-controls";
import type { DashboardMyCopy } from "./dashboard-shared-my-copy";
import type { useDashboardProfileDialog } from "./use-dashboard-profile-dialog";

/** 两个姓名分别显示缺失提示，首次打开空资料时只展示必填标记。 */
export function ProfileBilingualNameFields({
  copy,
  profileDialog,
}: {
  copy: DashboardMyCopy;
  profileDialog: ReturnType<typeof useDashboardProfileDialog>;
}) {
  return (
    <>
      <Field
        label={copy.chineseName}
        required
        error={profileDialog.attempted && !profileDialog.chineseName.trim() ? copy.chineseNameRequired : undefined}
      >
        <Input
          value={profileDialog.chineseName}
          onChange={(event) => profileDialog.setChineseName(event.target.value)}
        />
      </Field>

      <Field
        label={copy.englishName}
        required
        error={profileDialog.attempted && !profileDialog.englishName.trim() ? copy.englishNameRequired : undefined}
      >
        <Input
          value={profileDialog.englishName}
          onChange={(event) => profileDialog.setEnglishName(event.target.value)}
        />
      </Field>
    </>
  );
}
