package com.nostr.workspaces;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Match the NIP-19 mentions used by the web client while the WebView is asleep. */
final class NotificationMention {
    private static final String ALPHABET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
    private static final int[] GENERATORS = {0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3};
    private static final Pattern MENTION = Pattern.compile(
        "(?<![\\p{L}\\p{N}_:/?=&#.%])(?:nostr:)?((?:npub|nprofile)1[023456789acdefghjklmnpqrstuvwxyz]+)(?![\\p{L}\\p{N}_])",
        Pattern.CASE_INSENSITIVE);

    static boolean contains(String content, String owner) {
        if (owner == null || owner.length() != 64) return false;
        Matcher matcher = MENTION.matcher(content);
        while (matcher.find()) {
            String raw = matcher.group(1);
            if (raw.length() > 5000) continue;
            String lower = raw.toLowerCase(Locale.ROOT);
            if (!raw.equals(lower) && !raw.equals(raw.toUpperCase(Locale.ROOT))) continue;
            int separator = lower.indexOf('1');
            byte[] data = decode(lower, separator);
            if (data == null) continue;
            if (lower.startsWith("npub1")) {
                if (data.length == 32 && sameKey(data, 0, owner)) return true;
            } else {
                boolean matched = false, foundKey = false;
                int pos = 0;
                while (pos + 2 <= data.length) {
                    int type = data[pos++] & 255;
                    int len = data[pos++] & 255;
                    if (len == 0 || pos + len > data.length) { pos = -1; break; }
                    if (type == 0 && !foundKey) {
                        foundKey = true;
                        matched = len == 32 && sameKey(data, pos, owner);
                    }
                    pos += len;
                }
                if (pos == data.length && matched) return true;
            }
        }
        return false;
    }

    private static boolean sameKey(byte[] bytes, int start, String key) {
        for (int i = 0; i < 32; i++) {
            int high = Character.digit(key.charAt(2 * i), 16);
            int low = Character.digit(key.charAt(2 * i + 1), 16);
            if (high < 0 || low < 0 || (bytes[start + i] & 255) != high * 16 + low) return false;
        }
        return true;
    }

    private static int step(int checksum, int word) {
        int high = checksum >>> 25;
        int next = ((checksum & 0x1ffffff) << 5) ^ word;
        for (int i = 0; i < GENERATORS.length; i++) if (((high >>> i) & 1) != 0) next ^= GENERATORS[i];
        return next;
    }

    private static byte[] decode(String value, int separator) {
        int end = value.length() - 6;
        if (end <= separator + 1) return null;
        int checksum = 1;
        for (int i = 0; i < separator; i++) checksum = step(checksum, value.charAt(i) >>> 5);
        checksum = step(checksum, 0);
        for (int i = 0; i < separator; i++) checksum = step(checksum, value.charAt(i) & 31);
        byte[] bytes = new byte[(end - separator - 1) * 5 / 8];
        int bits = 0, buffer = 0, position = 0;
        for (int i = separator + 1; i < value.length(); i++) {
            int word = ALPHABET.indexOf(value.charAt(i));
            if (word < 0) return null;
            checksum = step(checksum, word);
            if (i >= end) continue;
            buffer = (buffer << 5) | word;
            bits += 5;
            if (bits >= 8) { bits -= 8; bytes[position++] = (byte)(buffer >>> bits); }
        }
        return checksum == 1 && bits < 5 && (buffer & ((1 << bits) - 1)) == 0 ? bytes : null;
    }
}
