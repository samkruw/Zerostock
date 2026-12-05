package ch.zerogen.zerostock;

import java.text.Normalizer;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

// Compare strings so that serials such as 00401 retain their leading zeros.
final class StablePlate {
    private static final Pattern NUMBER = Pattern.compile(
        "(?<![\\p{L}\\p{N}._/+–—−-])([0-9]{4,12})(?![\\p{L}\\p{N}._/+–—−-])");
    private String previous = "";
    private long lastFrame;

    String scan(String text, long now) {
        String value = Normalizer.normalize(text == null ? "" : text, Normalizer.Form.NFKC);
        Matcher matches = NUMBER.matcher(value.substring(0, Math.min(16000, value.length())));
        Set<String> numbers = new LinkedHashSet<>();
        while (matches.find() && numbers.size() < 2) numbers.add(matches.group(1));
        String current = numbers.size() == 1 ? numbers.iterator().next() : "";
        boolean stable = !current.isEmpty() && current.equals(previous) && now > lastFrame && now - lastFrame <= 2000;
        previous = current;
        lastFrame = now;
        return stable ? current : "";
    }

    void reset() { previous = ""; lastFrame = 0; }
}
