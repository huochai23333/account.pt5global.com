"use client";

import { useTranslations } from "next-intl";

import { useLocale } from "@/components/i18n/locale-provider";
import { getCompanyText } from "@/lib/company-config";

export type DashboardMyCopy = {
  bundleUnavailable: string;
  bundleSyncDescription: string;
  bundleSyncTitle: string;
  retrySync: string;
  sectionNavigationLabel: string;
  personalCenterTitle: string;
  personalCenterDescription: string;
  accountCenterTitle: string;
  accountCenterDescription: string;
  profileInfoTitle: string;
  profileInfoDescription: string;
  accountVerificationTitle: string;
  accountVerificationDescription: string;
  accountSwitcherTitle: string;
  accountSwitcherDescription: string;
  accountSwitcherAdd: string;
  accountSwitcherAddHint: string;
  accountSwitcherCurrent: string;
  accountSwitcherReady: string;
  accountSwitcherNeedsLogin: string;
  accountSwitcherSwitch: string;
  accountSwitcherReauthenticate: string;
  accountSwitcherRemove: string;
  accountSwitcherClear: string;
  accountSwitcherEmpty: string;
  accountSwitcherCurrentOnlySaved: string;
  accountSwitcherUnknownEmail: string;
  accountSwitcherUnavailable: string;
  accountSwitcherExpiredNotice: string;
  accountSwitcherSessionExpiredNotice: string;
  accountSwitcherRemoved: string;
  accountSwitcherCleared: string;
  accountSwitcherRemoveConfirm: string;
  accountSwitcherRemoveConfirmDescription: string;
  accountSwitcherClearConfirm: string;
  accountSwitcherClearConfirmDescription: string;
  accountSwitcherCancel: string;
  accountSwitcherRoleAdministrator: string;
  accountSwitcherRoleSalesman: string;
  accountSwitcherRoleClient: string;
  accountSwitcherRoleManager: string;
  accountSwitcherRoleOperator: string;
  accountSwitcherRoleFinance: string;
  accountSwitcherRolePromoter: string;
  accountSwitcherRoleRecruiter: string;
  editProfile: string;
  changePassword: string;
  passwordResetCountdown: (seconds: number) => string;
  copyInviteCode: string;
  refreshProfile: string;
  verificationTitle: string;
  verificationApproved: string;
  verificationPending: string;
  verificationEmpty: string;
  verificationApprovedDescription: string;
  verificationPendingDescription: string;
  verificationEmptyDescription: string;
  identityMediaTitle: string;
  copyright: string;
  privacy: string;
  terms: string;
  help: string;
  identitySubmit: string;
  identityLabel: string;
  identityPlaceholder: string;
  identityPendingDescription: string;
  identityApprovedDescription: string;
  retryEdit: string;
  passportSubmit: string;
  passportLabel: string;
  passportPlaceholder: string;
  passportPendingDescription: string;
  passportApprovedDescription: string;
  previewUnavailable: string;
  photoItem: (index: number) => string;
  delete: string;
  photoEmptyTitle: string;
  photoEmptyDescription: string;
  photoPendingDescription: string;
  photoApprovedDescription: string;
  videoEmptyTitle: string;
  videoEmptyDescription: string;
  videoPendingDescription: string;
  videoApprovedDescription: string;
  editProfileDescription: string;
  chineseName: string;
  englishName: string;
  chineseNameRequired: string;
  englishNameRequired: string;
  nameLabel: string;
  namePlaceholder: string;
  cityLabel: string;
  cityPlaceholder: string;
  saveProfile: string;
};

export function useDashboardMyCopy(): DashboardMyCopy {
  const t = useTranslations("DashboardMy");
  const { locale } = useLocale();
  const companyText = getCompanyText(locale === "en" ? "en" : "zh");

  return {
    bundleUnavailable: t("bundleUnavailable"),
    bundleSyncDescription: t("bundleSyncDescription"),
    bundleSyncTitle: t("bundleSyncTitle"),
    retrySync: t("retrySync"),
    sectionNavigationLabel: t("sectionNavigationLabel"),
    personalCenterTitle: t("personalCenterTitle"),
    personalCenterDescription: t("personalCenterDescription"),
    accountCenterTitle: t("accountCenterTitle"),
    accountCenterDescription: t("accountCenterDescription"),
    profileInfoTitle: t("profileInfoTitle"),
    profileInfoDescription: t("profileInfoDescription"),
    accountVerificationTitle: t("accountVerificationTitle"),
    accountVerificationDescription: t("accountVerificationDescription"),
    accountSwitcherTitle: t("accountSwitcherTitle"),
    accountSwitcherDescription: t("accountSwitcherDescription"),
    accountSwitcherAdd: t("accountSwitcherAdd"),
    accountSwitcherAddHint: t("accountSwitcherAddHint"),
    accountSwitcherCurrent: t("accountSwitcherCurrent"),
    accountSwitcherReady: t("accountSwitcherReady"),
    accountSwitcherNeedsLogin: t("accountSwitcherNeedsLogin"),
    accountSwitcherSwitch: t("accountSwitcherSwitch"),
    accountSwitcherReauthenticate: t("accountSwitcherReauthenticate"),
    accountSwitcherRemove: t("accountSwitcherRemove"),
    accountSwitcherClear: t("accountSwitcherClear"),
    accountSwitcherEmpty: t("accountSwitcherEmpty"),
    accountSwitcherCurrentOnlySaved: t("accountSwitcherCurrentOnlySaved"),
    accountSwitcherUnknownEmail: t("accountSwitcherUnknownEmail"),
    accountSwitcherUnavailable: t("accountSwitcherUnavailable"),
    accountSwitcherExpiredNotice: t("accountSwitcherExpiredNotice"),
    accountSwitcherSessionExpiredNotice: t("accountSwitcherSessionExpiredNotice"),
    accountSwitcherRemoved: t("accountSwitcherRemoved"),
    accountSwitcherCleared: t("accountSwitcherCleared"),
    accountSwitcherRemoveConfirm: t("accountSwitcherRemoveConfirm"),
    accountSwitcherRemoveConfirmDescription: t(
      "accountSwitcherRemoveConfirmDescription",
    ),
    accountSwitcherClearConfirm: t("accountSwitcherClearConfirm"),
    accountSwitcherClearConfirmDescription: t(
      "accountSwitcherClearConfirmDescription",
    ),
    accountSwitcherCancel: t("accountSwitcherCancel"),
    accountSwitcherRoleAdministrator: t("accountSwitcherRoleAdministrator"),
    accountSwitcherRoleSalesman: t("accountSwitcherRoleSalesman"),
    accountSwitcherRoleClient: t("accountSwitcherRoleClient"),
    accountSwitcherRoleManager: t("accountSwitcherRoleManager"),
    accountSwitcherRoleOperator: t("accountSwitcherRoleOperator"),
    accountSwitcherRoleFinance: t("accountSwitcherRoleFinance"),
    accountSwitcherRolePromoter: t("accountSwitcherRolePromoter"),
    accountSwitcherRoleRecruiter: t("accountSwitcherRoleRecruiter"),
    editProfile: t("editProfile"),
    changePassword: t("changePassword"),
    passwordResetCountdown: (seconds) => t("passwordResetCountdown", { seconds }),
    copyInviteCode: t("copyInviteCode"),
    refreshProfile: t("refreshProfile"),
    verificationTitle: t("verificationTitle"),
    verificationApproved: t("verificationApproved"),
    verificationPending: t("verificationPending"),
    verificationEmpty: t("verificationEmpty"),
    verificationApprovedDescription: t("verificationApprovedDescription"),
    verificationPendingDescription: t("verificationPendingDescription"),
    verificationEmptyDescription: t("verificationEmptyDescription"),
    identityMediaTitle: t("identityMediaTitle"),
    copyright: companyText.copyright,
    privacy: t("privacy"),
    terms: t("terms"),
    help: t("help"),
    identitySubmit: t("identitySubmit"),
    identityLabel: t("identityLabel"),
    identityPlaceholder: t("identityPlaceholder"),
    identityPendingDescription: t("identityPendingDescription"),
    identityApprovedDescription: t("identityApprovedDescription"),
    retryEdit: t("retryEdit"),
    passportSubmit: t("passportSubmit"),
    passportLabel: t("passportLabel"),
    passportPlaceholder: t("passportPlaceholder"),
    passportPendingDescription: t("passportPendingDescription"),
    passportApprovedDescription: t("passportApprovedDescription"),
    previewUnavailable: t("previewUnavailable"),
    photoItem: (index: number) => t("photoItem", { index }),
    delete: t("delete"),
    photoEmptyTitle: t("photoEmptyTitle"),
    photoEmptyDescription: t("photoEmptyDescription"),
    photoPendingDescription: t("photoPendingDescription"),
    photoApprovedDescription: t("photoApprovedDescription"),
    videoEmptyTitle: t("videoEmptyTitle"),
    videoEmptyDescription: t("videoEmptyDescription"),
    videoPendingDescription: t("videoPendingDescription"),
    videoApprovedDescription: t("videoApprovedDescription"),
    editProfileDescription: t("editProfileDescription"),
    chineseName: t("chineseName"),
    englishName: t("englishName"),
    chineseNameRequired: t("chineseNameRequired"),
    englishNameRequired: t("englishNameRequired"),
    nameLabel: t("nameLabel"),
    namePlaceholder: t("namePlaceholder"),
    cityLabel: t("cityLabel"),
    cityPlaceholder: t("cityPlaceholder"),
    saveProfile: t("saveProfile"),
  };
}
