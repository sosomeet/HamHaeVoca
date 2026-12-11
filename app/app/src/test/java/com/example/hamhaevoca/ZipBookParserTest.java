package com.example.hamhaevoca;

import com.example.hamhaevoca.parser.ZipBookParser;

import org.junit.Test;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.Assert.assertEquals;

public class ZipBookParserTest {
    @Test
    public void createsSeparateBooksAndPreservesDuplicateBaseNames() throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            add(zip, "First/단어.csv", "Vocabulary,Mean\nanchor,닻\n");
            add(zip, "Second/단어.tsv", "Vocabulary\tMean\nbeacon\t등대\n");
            add(zip, "empty.txt", "Vocabulary,Mean\n");
            add(zip, "__MACOSX/._data.csv", "Vocabulary,Mean\nignored,무시\n");
        }
        ZipBookParser.Result result = ZipBookParser.parse(bytes.toByteArray());
        assertEquals(Arrays.asList("단어", "단어 (2)"), new ArrayList<>(result.books.keySet()));
        assertEquals("anchor", result.books.get("단어").get(0).getTerm());
        assertEquals("beacon", result.books.get("단어 (2)").get(0).getTerm());
        assertEquals(Collections.singletonList("empty.txt"), result.skipped);
    }

    private void add(ZipOutputStream zip, String name, String text) throws Exception {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(text.getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }
}
