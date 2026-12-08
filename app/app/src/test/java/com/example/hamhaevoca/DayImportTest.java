package com.example.hamhaevoca;

import com.example.hamhaevoca.model.ParseResult;
import com.example.hamhaevoca.model.VocabItem;
import com.example.hamhaevoca.parser.DelimitedTextParser;

import org.junit.Test;

import java.util.Arrays;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

public class DayImportTest {
    @Test
    public void selectedDaysKeepTheirOwnCopiesAndExamples() {
        ParseResult parsed = DelimitedTextParser.parse(
                "Vocabulary,Mean,Day,Category,Example\n"
                        + "anchor,닻,3,,Use the anchor.\n"
                        + "anchor,닻,1,,Drop the anchor.\n"
                        + "anchor,닻,1,,Duplicate.\n"
                        + "beacon,등대,2,,\n"
                        + "rope,밧줄,,,\n", "쉼표");

        Map<String, List<VocabItem>> groups = parsed.toVocabItemsByDay(new HashSet<>(Arrays.asList("3", "1")));
        assertEquals(Arrays.asList("1", "3"), new ArrayList<>(groups.keySet()));
        assertEquals(1, groups.get("1").size());
        assertEquals("Drop the anchor.", groups.get("1").get(0).getExample());
        assertEquals("Use the anchor.", groups.get("3").get(0).getExample());
        assertTrue(parsed.toVocabItemsByDay(Collections.emptySet()).isEmpty());
        assertEquals(3, parsed.toVocabItems().size());
    }
}
