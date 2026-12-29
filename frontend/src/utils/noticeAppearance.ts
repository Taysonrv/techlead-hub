import {
  AlternateEmailRounded, CampaignOutlined, ChatBubbleOutlineRounded, CheckCircleOutlineRounded,
  ErrorOutlineRounded, EventOutlined, GroupsOutlined, Inventory2Outlined, LightbulbOutlined, PersonAddAltRounded,
  SystemUpdateAltOutlined, TaskAltRounded, WarningAmberRounded,
} from "@mui/icons-material";
import { notificationStyle, type NoticeKind } from "./notificationStyle";

const icons = {
  APP_VERSION: SystemUpdateAltOutlined, SIMER_VERSION: Inventory2Outlined, AZURE_COMPLETED: TaskAltRounded,
  AZURE_UPDATED: CampaignOutlined, USER_ONLINE: PersonAddAltRounded, CHAT_MESSAGE: ChatBubbleOutlineRounded,
  CHAT_MENTION: AlternateEmailRounded, OPERATION_ALERT: WarningAmberRounded, KNOWN_PROBLEM: LightbulbOutlined,
  MEETING_REMINDER: EventOutlined, TEAM_ACTION: GroupsOutlined, CRITICAL: ErrorOutlineRounded,
  ERROR: ErrorOutlineRounded, SUCCESS: CheckCircleOutlineRounded,
};

export function noticeAppearance(kind: NoticeKind, title: string, dark: boolean) {
  const style = notificationStyle(kind, title, dark);
  return { ...style, Icon: icons[style.key] ?? WarningAmberRounded };
}
