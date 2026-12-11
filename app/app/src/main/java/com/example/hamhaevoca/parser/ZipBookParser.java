package com.example.hamhaevoca.parser;

import com.example.hamhaevoca.model.ParseResult;
import com.example.hamhaevoca.model.VocabItem;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

public final class ZipBookParser {
    private static final int MAX_ENTRIES = 256;
    private static final int MAX_EXPANDED_BYTES = 20 * 1024 * 1024;
    private static final int MAX_WORDS = 50000;

    private ZipBookParser() {}

    public static final class Result {
        public final Map<String, List<VocabItem>> books = new LinkedHashMap<>();
        public final List<String> skipped = new ArrayList<>();
    }

    public static Result parse(byte[] archive) throws IOException {
        Result result = new Result();
        byte[] buffer = new byte[8192];
        int entries = 0, expandedBytes = 0, totalWords = 0;
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(archive))) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                if (++entries > MAX_ENTRIES) throw new IOException("Too many ZIP entries.");
                String path = entry.getName().replace('\\', '/');
                String name = path.substring(path.lastIndexOf('/') + 1);
                String lower = name.toLowerCase(Locale.ROOT);
                boolean xlsx = lower.endsWith(".xlsx");
                boolean supported = !entry.isDirectory() && !path.startsWith("__MACOSX/")
                        && !name.startsWith(".") && !name.startsWith("~$")
                        && (xlsx || lower.endsWith(".csv") || lower.endsWith(".tsv") || lower.endsWith(".txt"));
                ByteArrayOutputStream bytes = supported ? new ByteArrayOutputStream() : null;
                int read;
                while ((read = zip.read(buffer)) != -1) {
                    expandedBytes += read;
                    if (expandedBytes > MAX_EXPANDED_BYTES) throw new IOException("ZIP exceeds 20 MB after extraction.");
                    if (supported) bytes.write(buffer, 0, read);
                }
                if (!supported) continue;
                List<VocabItem> words;
                try {
                    byte[] content = bytes.toByteArray();
                    ParseResult parsed = xlsx ? XlsxParser.parseFirstSheet(new ByteArrayInputStream(content))
                            : DelimitedTextParser.parse(new String(content, StandardCharsets.UTF_8), "자동");
                    words = parsed.toVocabItems();
                } catch (Exception error) {
                    result.skipped.add(path);
                    continue;
                }
                if (words.isEmpty()) {
                    result.skipped.add(path);
                    continue;
                }
                totalWords += words.size();
                if (totalWords > MAX_WORDS) throw new IOException("ZIP contains more than 50000 words.");
                String base = name.substring(0, name.lastIndexOf('.'));
                String bookName = base;
                for (int suffix = 2; result.books.containsKey(bookName); suffix++) bookName = base + " (" + suffix + ")";
                result.books.put(bookName, words);
            }
        }
        return result;
    }
}
