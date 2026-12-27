package app

import (
	"testing"
)

func TestFIFOApplySettlements(t *testing.T) {
	items := []AgingItem{
		{JournalID: "JR-1", Amount: 5_000_000, DaysOld: 45, Bucket: "31-60"},
		{JournalID: "JR-2", Amount: 3_000_000, DaysOld: 10, Bucket: "0-30"},
	}
	// Fully settle JR-1 and partially settle JR-2 (1M paid on JR-2).
	rem := fifoApplySettlements(items, 6_000_000)
	if len(rem) != 1 || rem[0].JournalID != "JR-2" || rem[0].Amount != 2_000_000 {
		t.Fatalf("unexpected FIFO result: %+v", rem)
	}
	// Over-settlement returns empty slice without panic.
	if empty := fifoApplySettlements(items, 20_000_000); len(empty) != 0 {
		t.Fatalf("expected empty slice, got %+v", empty)
	}
}

func TestAgingBucketBoundaries(t *testing.T) {
	cases := map[int]string{
		0:   "0-30",
		30:  "0-30",
		31:  "31-60",
		60:  "31-60",
		61:  "61-90",
		90:  "61-90",
		91:  ">90",
		180: ">90",
	}
	for days, want := range cases {
		if got := agingBucket(days); got != want {
			t.Fatalf("agingBucket(%d) = %q, want %q", days, got, want)
		}
	}
}
