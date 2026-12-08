package com.example.hamhaevoca;

import com.example.hamhaevoca.util.NaturalNameOrder;

import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

public class NaturalNameOrderTest {
    @Test
    public void sortsDayNumbersByValueInBothDirections() {
        List<String> names = Arrays.asList("기초 - Day 10", "기초 - day 9", "기초 - Day 2", "기초 - Day 1");
        Collections.sort(names, NaturalNameOrder::compare);
        assertEquals(Arrays.asList("기초 - Day 1", "기초 - Day 2", "기초 - day 9", "기초 - Day 10"), names);
        Collections.sort(names, (a, b) -> NaturalNameOrder.compare(b, a));
        assertEquals(Arrays.asList("기초 - Day 10", "기초 - day 9", "기초 - Day 2", "기초 - Day 1"), names);
    }

    @Test
    public void comparesMultipleNumberRunsAndNumbersLargerThanLong() {
        assertTrue(NaturalNameOrder.compare("단원 2 Day 9", "단원 2 Day 10") < 0);
        assertTrue(NaturalNameOrder.compare("Day 99999999999999999999", "Day 100000000000000000000") < 0);
        assertTrue(NaturalNameOrder.compare("Day 2", "Day 02") < 0);
        assertEquals(0, NaturalNameOrder.compare("DAY 2", "day 2"));
    }
}
