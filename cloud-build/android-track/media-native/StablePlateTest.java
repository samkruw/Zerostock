package ch.zerogen.zerostock;

public final class StablePlateTest {
    private static void expect(String value, String expected) {
        if (!expected.equals(value)) throw new AssertionError("Wanted " + expected + ", found " + value);
    }
    public static void main(String[] args) {
        StablePlate plate = new StablePlate();
        expect(plate.scan("Container : 00401",100),"");
        expect(plate.scan("００４０１",450),"00401");
        expect(plate.scan("00401 + 0400",800),"");
        expect(plate.scan("0400",1100),"");
        expect(plate.scan("00401",1400),"");
        expect(plate.scan("00401",4000),"");
        expect(plate.scan("00401",4400),"00401");
        plate.reset();
        for (String bad : new String[]{"2026-12-05","a00401B","CHF 400.00","123","1234567890123","4000.50"}) {
            expect(plate.scan(bad,5000),"");
            expect(plate.scan(bad,5400),"");
        }
        expect(plate.scan("Container 0400, Service",5800),"");
        expect(plate.scan("0400",6200),"0400");
        System.out.println("Live plate recognition tests passed.");
    }
}
