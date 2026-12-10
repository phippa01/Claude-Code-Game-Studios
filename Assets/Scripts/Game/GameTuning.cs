using UnityEngine;

/// <summary>
/// Every gameplay number for the shift, delivery jobs, crashes, traffic and near-misses (Stories 002 and 004).
/// Edit Assets/Data/GameTuning.asset in the Inspector; no gameplay numbers live in code.
/// </summary>
[CreateAssetMenu(menuName = "Neon Courier/Game Tuning")]
public class GameTuning : ScriptableObject
{
    /// <summary>Shift clock at the start of a shift (seconds).</summary>
    [Header("Shift clock")]
    [Tooltip("Seconds on the shift clock when a shift starts.")]
    public float StartSeconds = 60f;

    /// <summary>Clock value below which the HUD warns and the tick sound plays (seconds).</summary>
    [Tooltip("Below this many seconds the clock turns red and ticks.")]
    public float LowTimeWarningSeconds = 10f;

    /// <summary>Minimum straight-line distance to the first drop-offs (m).</summary>
    [Header("Delivery jobs")]
    [Tooltip("Closest a drop-off can be (straight line, metres) for the first jobs.")]
    public float FirstJobMinDistance = 300f;

    /// <summary>Maximum straight-line distance to the first drop-offs (m).</summary>
    [Tooltip("Farthest a drop-off can be (straight line, metres) for the first jobs.")]
    public float FirstJobMaxDistance = 480f;

    /// <summary>Job number from which jobs get harder.</summary>
    [Tooltip("From this job number on, drop-offs get farther and time bonuses shrink (brief: about the third delivery).")]
    public int DifficultyStartsAtJob = 3;

    /// <summary>Extra minimum distance per job past the difficulty start (m).</summary>
    [Tooltip("Each job past the difficulty start pushes the minimum drop-off distance out by this many metres.")]
    public float DistanceStepPerJob = 45f;

    /// <summary>Cap on the minimum job distance (m).</summary>
    [Tooltip("The minimum drop-off distance never grows beyond this (metres).")]
    public float MaxJobMinDistance = 560f;

    /// <summary>Width of the distance window above the minimum (m).</summary>
    [Tooltip("Drop-offs are picked between the minimum distance and the minimum plus this (metres).")]
    public float JobDistanceSpread = 200f;

    /// <summary>Straight-line speed used to estimate a job's driving time (m/s).</summary>
    [Tooltip("Assumed straight-line progress speed in m/s. Lower = more generous time bonuses.")]
    public float ExpectedProgressSpeed = 16f;

    /// <summary>Time bonus multiplier for the early jobs.</summary>
    [Tooltip("Time bonus = estimated driving time x this. 1.5 = 50% spare time on the first jobs.")]
    public float BonusGenerosityStart = 1.5f;

    /// <summary>Generosity lost per job past the difficulty start.</summary>
    [Tooltip("Each job past the difficulty start removes this much generosity.")]
    public float BonusGenerosityStep = 0.1f;

    /// <summary>Lowest generosity.</summary>
    [Tooltip("Generosity never drops below this.")]
    public float BonusGenerosityMin = 0.95f;

    /// <summary>Smallest possible time bonus (s).</summary>
    [Tooltip("A delivery always adds at least this many seconds.")]
    public float MinBonusSeconds = 8f;

    /// <summary>Seconds lost per crash.</summary>
    [Header("Crashes")]
    [Tooltip("Seconds removed from the clock by a crash.")]
    public float CrashPenaltySeconds = 3f;

    /// <summary>Impact speed that counts as a crash (m/s).</summary>
    [Tooltip("Impact speed in m/s (into the thing you hit) that counts as a crash. Gentle scrapes below this are free.")]
    public float CrashSpeedThreshold = 11f;

    /// <summary>Time after a crash during which no new crash counts (s).</summary>
    [Tooltip("After a crash, further hits within this many seconds cost nothing (stops one pile-up costing 9 seconds).")]
    public float CrashCooldownSeconds = 1.2f;

    /// <summary>Fraction of speed kept after hitting a traffic car.</summary>
    [Tooltip("0..1. Fraction of speed the car keeps after hitting a traffic car.")]
    public float TrafficCrashSpeedKept = 0.5f;

    /// <summary>Traffic cars at the start of a shift.</summary>
    [Header("Traffic")]
    [Tooltip("Number of traffic cars around the player at the start of a shift.")]
    public int TrafficBaseCount = 16;

    /// <summary>Extra traffic cars per job past the difficulty start.</summary>
    [Tooltip("Each job past the difficulty start adds this many traffic cars.")]
    public int TrafficPerJob = 4;

    /// <summary>Most traffic cars at once.</summary>
    [Tooltip("Hard cap on traffic cars at once (performance).")]
    public int TrafficMaxCount = 44;

    /// <summary>Traffic cruising speed (m/s).</summary>
    [Tooltip("Traffic cruising speed in m/s (13 m/s is about 47 km/h).")]
    public float TrafficSpeed = 13f;

    /// <summary>Traffic never spawns closer than this to the player (m).</summary>
    [Tooltip("Traffic never spawns closer than this to the player (metres).")]
    public float TrafficSpawnMinDistance = 70f;

    /// <summary>Traffic spawns within this distance of the player (m).</summary>
    [Tooltip("Traffic spawns within this distance of the player (metres).")]
    public float TrafficSpawnRadius = 230f;

    /// <summary>Traffic farther than this, and out of view, is removed (m).</summary>
    [Tooltip("Traffic farther than this from the player, and out of view, is recycled (metres).")]
    public float TrafficDespawnDistance = 280f;

    /// <summary>Gap that counts as a near-miss (m).</summary>
    [Header("Near-miss")]
    [Tooltip("Passing a traffic car with less than this gap (metres) without touching it is a near-miss.")]
    public float NearMissGap = 1.6f;

    /// <summary>Minimum player speed for a near-miss (m/s).</summary>
    [Tooltip("Near-misses only count above this speed (m/s).")]
    public float NearMissMinSpeed = 12f;

    /// <summary>Boost meter units gained per near-miss.</summary>
    [Tooltip("Boost meter units added by one near-miss (meter size is in CarTuning).")]
    public float NearMissBoost = 20f;
}
