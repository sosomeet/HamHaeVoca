package com.example.hamhaevoca.util;

public final class NaturalNameOrder {
    private NaturalNameOrder() {}

    public static int compare(String left, String right) {
        int leftIndex = 0, rightIndex = 0;
        int zeroPaddingOrder = 0;
        while (leftIndex < left.length() && rightIndex < right.length()) {
            char a = left.charAt(leftIndex);
            char b = right.charAt(rightIndex);
            if (isDigit(a) && isDigit(b)) {
                int leftEnd = digitEnd(left, leftIndex);
                int rightEnd = digitEnd(right, rightIndex);
                int leftStart = skipZeros(left, leftIndex, leftEnd);
                int rightStart = skipZeros(right, rightIndex, rightEnd);
                int lengthOrder = Integer.compare(leftEnd - leftStart, rightEnd - rightStart);
                if (lengthOrder != 0) return lengthOrder;
                while (leftStart < leftEnd) {
                    int digitOrder = Character.compare(left.charAt(leftStart++), right.charAt(rightStart++));
                    if (digitOrder != 0) return digitOrder;
                }
                if (zeroPaddingOrder == 0) {
                    zeroPaddingOrder = Integer.compare(leftEnd - leftIndex, rightEnd - rightIndex);
                }
                leftIndex = leftEnd;
                rightIndex = rightEnd;
            } else {
                int nameOrder = Character.compare(foldCase(a), foldCase(b));
                if (nameOrder != 0) return nameOrder;
                leftIndex++;
                rightIndex++;
            }
        }
        int endOrder = Integer.compare(left.length() - leftIndex, right.length() - rightIndex);
        return endOrder == 0 ? zeroPaddingOrder : endOrder;
    }

    private static boolean isDigit(char value) {
        return value >= '0' && value <= '9';
    }

    private static int digitEnd(String value, int index) {
        while (index < value.length() && isDigit(value.charAt(index))) index++;
        return index;
    }

    private static int skipZeros(String value, int index, int end) {
        while (index < end && value.charAt(index) == '0') index++;
        return index;
    }

    private static char foldCase(char value) {
        return Character.toLowerCase(Character.toUpperCase(value));
    }
}
