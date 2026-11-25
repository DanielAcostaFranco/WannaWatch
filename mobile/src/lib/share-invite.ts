// We can't email friends ourselves, so after inviting someone we offer the system share sheet
// (Messages, WhatsApp…) with a short note telling them which email to sign in with.
import { Share } from 'react-native';

import { t } from './i18n';

export function shareInvite(groupName: string, email: string) {
  return Share.share({
    message: t('I added you to “{group}” on WannaWatch so we can find movies we all want to watch. Open WannaWatch, go to Together and sign in with {email} to join.', { group: groupName, email }),
  }).catch(() => {});
}
