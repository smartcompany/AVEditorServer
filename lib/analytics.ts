/**
 * Event names the app sends (documentation + dashboard labels). The server
 * accepts any short snake_case name (see [isAllowedEvent]) so new app
 * events land without a server deploy.
 */
export const ANALYTICS_EVENTS = [
  // install / entry / sessions
  "first_open",
  "app_open",
  "install_attribution",
  "session_start",
  "app_background",
  "app_foreground",
  "screen_view",
  "screen_exit",
  // an A/B test decided which screen a button opens (lib/experiments.ts)
  "ab_exposure",
  "error_shown",
  "app_crash",
  // home / import
  "media_pick_open",
  "media_pick_cancel",
  "media_pick_done",
  "media_pick_failed",
  "permission_denied",
  "permission_settings_open",
  "project_create_failed",
  "project_opened",
  // editing depth
  "project_created",
  "project_saved",
  "project_unsaved_exit",
  "editor_open",
  "editor_loaded",
  "editor_load_failed",
  "editor_exit",
  "split_applied",
  "segment_deleted",
  "undo",
  "redo",
  "canvas_ratio_changed",
  "effect_picked",
  "look_picked",
  // auto cut
  "auto_cut_created",
  "auto_cut_theme",
  "auto_cut_made",
  "auto_cut_edit",
  "auto_cut_failed",
  "auto_cut_ai_open",
  "auto_cut_ai_start",
  "auto_cut_ai_made",
  "auto_cut_ai_failed",
  "auto_cut_themes_failed",
  // a cut of recent videos offered on Home
  "auto_cut_suggest_made",
  "auto_cut_suggest_shown",
  "auto_cut_suggest_open",
  "auto_cut_suggest_hide",
  "auto_cut_suggest_failed",
  // cutting one video into separate files, or taking its sound
  "video_cut_mode",
  "video_cut_saved",
  "video_cut_failed",
  "video_cut_cancelled",
  "video_cut_closed",
  // crop / turn of a clip in the editor
  "clip_framed",
  "auto_captions_open",
  "auto_captions_dismissed",
  "auto_captions_start",
  "auto_captions_cancelled",
  "text_added",
  "text_style_applied",
  "transition_applied",
  "music_added",
  "music_duck_changed",
  "sticker_added",
  "sticker_replaced",
  "voice_record_started",
  "voice_record_committed",
  "timeline_media_appended",
  "timeline_ending_added",
  // export
  "export_tap",
  "export_started",
  "export_completed",
  "export_failed",
  "export_restarted",
  "export_copy_failed",
  "youtube_upload_started",
  "youtube_upload_completed",
  "youtube_upload_failed",
  "thumbnail_text",
  "thumbnail_photo",
  "thumbnail_saved",
  "youtube_thumbnail_set",
  "youtube_thumbnail_failed",
  "tiktok_post_started",
  "tiktok_post_failed",
  "share_handoff",
  "album_saved",
  "album_save_failed",
  "youtube_account_switched",
  "tiktok_account_connected",
  "tiktok_post_completed",
  // retention loops
  "resume_draft_tap",
  "share_target_tap",
  "share_more_tap",
  "continue_after_export",
  "start_new_after_export",
  "retention_draft_scheduled",
  "retention_share_scheduled",
  "retention_catalog_scheduled",
  "retention_push_tap",
  // state: allowed / quiet / denied / undecided, when it changes
  "notification_permission",
  "notification_prompt_shown",
  "notification_prompt_answer",
  "notices_open",
  "remote_push_tap",
  "share_app",
  // monetization
  "premium_sheet_shown",
  "premium_choice_pro",
  "premium_choice_ad",
  "premium_choice_strip",
  "premium_choice_free_today",
  "premium_choice_close",
  "premium_ad_waived",
  "ad_unlock_success",
  "ad_unlock_failed",
  "ad_shown",
  "ad_closed",
  "ad_failed",
  "ad_revenue",
  "paywall_open",
  "paywall_catalog",
  "auto_captions_generated",
  "auto_captions_failed",
  "text_batch_edited",
  "purchase_success",
  "purchase_cancelled",
  "purchase_failed",
  "restore_success",
  "restore_failed",
  // plan state on the device: what changed it, and checks that failed
  "plan_changed",
  "plan_check_failed",
  "plan_verify_failed",
  "plan_late_receipt",
] as const;

export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];

const EVENT_NAME = /^[a-z][a-z0-9_]{2,47}$/;

/** Short snake_case names only, so junk cannot flood the table. */
export function isAllowedEvent(name: unknown): name is string {
  return typeof name === "string" && EVENT_NAME.test(name);
}

/** Usage funnel shown on the dashboard, in order. */
export const FUNNEL_STEPS: { event: AnalyticsEvent; label: string }[] = [
  { event: "first_open", label: "설치 후 첫 실행" },
  { event: "project_created", label: "프로젝트 생성" },
  { event: "editor_open", label: "편집 화면 진입" },
  { event: "text_added", label: "텍스트 추가" },
  { event: "transition_applied", label: "전환 효과 적용" },
  { event: "export_tap", label: "내보내기 시도" },
  { event: "export_completed", label: "내보내기 완료" },
  { event: "resume_draft_tap", label: "미완성 이어하기" },
  { event: "share_target_tap", label: "공유 실행" },
];

export const EVENTS_TABLE = "aveditor_events";
