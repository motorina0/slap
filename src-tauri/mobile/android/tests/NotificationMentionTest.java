package com.nostr.workspaces;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import org.junit.Test;

public final class NotificationMentionTest {
    private static final String OWNER = "abababababababababababababababababababababababababababababababab";
    private static final String NPUB = "npub14w46h2at4w46h2at4w46h2at4w46h2at4w46h2at4w46h2at4w4scf6zts";
    private static final String PROFILE = "nprofile1qyfhwumn8ghj7un9d3shjtn90psk6urvv5qzp2at4w46h2at4w46h2at4w46h2at4w46h2at4w46h2at4w46h2atg0lw45";

    @Test public void recognizesMentionsIncludingProfilesWithRelayHints() {
        assertTrue(NotificationMention.contains("Hi nostr:" + NPUB + "!", OWNER));
        assertTrue(NotificationMention.contains("@" + PROFILE, OWNER));
    }

    @Test public void ignoresOtherUsersAndLinks() {
        assertFalse(NotificationMention.contains("@" + PROFILE, OWNER.replace('b', 'c')));
        assertFalse(NotificationMention.contains("https://example.org/" + NPUB, OWNER));
        assertFalse(NotificationMention.contains("person" + NPUB, OWNER));
    }

    @Test public void rejectsDamagedIdentifiers() {
        assertFalse(NotificationMention.contains(NPUB.substring(0, NPUB.length() - 1) + "q", OWNER));
        assertFalse(NotificationMention.contains(PROFILE.substring(0, 40), OWNER));
        assertFalse(NotificationMention.contains("nPub" + NPUB.substring(4), OWNER));
    }
}
