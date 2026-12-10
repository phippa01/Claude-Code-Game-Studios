using UnityEngine;

/// <summary>
/// All handling and chase-camera numbers for the arcade car.
/// Implements design/game-brief.md MVP feature 1 (Story 001). Edit in the Inspector; no gameplay numbers live in code.
/// </summary>
[CreateAssetMenu(menuName = "Neon Courier/Car Tuning")]
public class CarTuning : ScriptableObject
{
    [Header("Speed")]
    /// <summary>Forward top speed (m/s).</summary>
    [Tooltip("Forward top speed in metres per second. 45 m/s is about 162 km/h.")]
    public float TopSpeed = 45f;

    /// <summary>Reverse top speed (m/s).</summary>
    [Tooltip("Reverse top speed in metres per second.")]
    public float ReverseTopSpeed = 14f;

    /// <summary>Throttle acceleration (m/s^2), forward and reverse.</summary>
    [Tooltip("Acceleration from throttle in m/s^2 (also used for reverse). Higher = punchier launch.")]
    public float Acceleration = 20f;

    /// <summary>Braking deceleration (m/s^2).</summary>
    [Tooltip("Deceleration while braking (pressing the opposite direction to travel) in m/s^2.")]
    public float BrakingDeceleration = 55f;

    /// <summary>Deceleration with no input (m/s^2).</summary>
    [Tooltip("Deceleration when no throttle is held, in m/s^2. The car has zero friction, so this is its only rolling drag.")]
    public float CoastDeceleration = 6f;

    /// <summary>Deceleration back to top speed after a boost (m/s^2).</summary>
    [Tooltip("How fast the car sheds speed above its current top speed (after a boost ends), in m/s^2.")]
    public float OverspeedDeceleration = 12f;

    /// <summary>Forward speed below which brake switches to reverse (m/s).</summary>
    [Tooltip("When braking, once forward speed drops below this (m/s) the opposite key accelerates the other way instead of braking.")]
    public float StopSpeedThreshold = 0.5f;

    [Header("Steering")]
    /// <summary>Yaw rate at full steer before speed scaling (degrees/second).</summary>
    [Tooltip("Maximum turn rate in degrees per second at full steering input, before speed scaling. Higher = twitchier.")]
    public float SteeringRate = 120f;

    /// <summary>Speed at which steering reaches full authority (m/s).</summary>
    [Tooltip("Below this speed (m/s) steering is scaled down so the car cannot spin on the spot.")]
    public float SteeringFullAuthoritySpeed = 5f;

    /// <summary>Steering multiplier over speed fraction (X = |speed| / TopSpeed, Y = multiplier).</summary>
    [Tooltip("Steering multiplier vs speed. X = speed as a fraction of top speed (0..1), Y = multiplier. Default: full steering when slow, 0.4 at top speed.")]
    public AnimationCurve SteeringBySpeed = AnimationCurve.Linear(0f, 1f, 1f, 0.4f);

    [Header("Grip and drift")]
    /// <summary>Normal lateral grip (1/s).</summary>
    [Tooltip("Lateral grip in 1/s: rate at which sideways velocity is removed. About 10 = snappy and planted. Lower = floatier.")]
    public float GripNormal = 10f;

    /// <summary>Lateral grip while drifting (1/s).</summary>
    [Tooltip("Lateral grip in 1/s while drifting. Lower than GripNormal so the rear slides out.")]
    public float GripDrift = 1.2f;

    /// <summary>Steering multiplier while drifting.</summary>
    [Tooltip("Multiplier on steering rate while drifting (1 = none, 1.5 = 50% tighter).")]
    public float DriftSteeringBonus = 1.5f;

    /// <summary>Fraction of sideways-grip loss converted back into forward push while drifting (0..1).</summary>
    [Tooltip("0..1. While drifting, this fraction of the sideways speed removed by grip is pushed forward instead, so speed is carried through the corner.")]
    public float DriftSpeedRetention = 0.6f;

    /// <summary>Minimum speed to drift (m/s).</summary>
    [Tooltip("Drift needs at least this speed in m/s (to start, and to stay in a drift).")]
    public float DriftMinSpeed = 10f;

    /// <summary>Minimum steer input to start a drift (0..1).</summary>
    [Tooltip("Steer input (0..1) needed together with the drift key to start a drift.")]
    public float DriftSteerThreshold = 0.2f;

    [Header("Boost")]
    /// <summary>Top-speed multiplier while boosting.</summary>
    [Tooltip("Top speed is multiplied by this while boosting (1.4 = 63 m/s with default top speed).")]
    public float BoostTopSpeedMultiplier = 1.4f;

    /// <summary>Extra forward acceleration while boosting (m/s^2).</summary>
    [Tooltip("Extra forward acceleration while boosting, in m/s^2. Applies even with no throttle.")]
    public float BoostAcceleration = 40f;

    /// <summary>Boost meter drain while boosting (units/second).</summary>
    [Tooltip("Boost meter units spent per second while boosting.")]
    public float BoostDrainPerSecond = 35f;

    /// <summary>Boost meter refill while not holding boost (units/second).</summary>
    [Tooltip("Boost meter units refilled per second while the boost key is NOT held.")]
    public float BoostRefillPerSecond = 6f;

    /// <summary>Boost meter capacity (units).</summary>
    [Tooltip("Boost meter capacity in units. The car starts full.")]
    public float BoostMeterMax = 100f;

    [Header("Walls and body")]
    /// <summary>Deceleration while scraping a wall (m/s^2).</summary>
    [Tooltip("Deceleration in m/s^2 while touching a wall and moving into or along it. Keep below Acceleration so reversing out always works.")]
    public float WallScrapeDeceleration = 15f;

    /// <summary>Tolerance for "moving along the wall" (dot of travel direction and wall normal).</summary>
    [Tooltip("Scrape applies while the travel direction points into the wall or along it, up to this much away from it (0 = exactly parallel, 0.05 = slightly away). Stops the slowdown flickering when sliding along a wall.")]
    public float WallScrapeAlongTolerance = 0.05f;

    /// <summary>Contacts with normal.y below this count as walls.</summary>
    [Tooltip("A contact counts as a wall when its normal's Y component is below this (0 = vertical wall, 1 = flat ground).")]
    public float WallNormalMaxY = 0.5f;

    /// <summary>Centre of mass lowering (m).</summary>
    [Tooltip("Metres the centre of mass is lowered below the car's pivot.")]
    public float CenterOfMassDrop = 0.3f;

    [Header("Chase camera")]
    /// <summary>Camera distance behind the car (m).</summary>
    [Tooltip("Metres behind the car.")]
    public float CameraDistance = 7f;

    /// <summary>Camera height above the car pivot (m).</summary>
    [Tooltip("Metres above the car pivot. Low = more speed feel.")]
    public float CameraHeight = 2.2f;

    /// <summary>Look-at point ahead of the car (m).</summary>
    [Tooltip("Metres ahead of the car the camera looks at.")]
    public float CameraLookAhead = 5f;

    /// <summary>Look-at point height above the car pivot (m).</summary>
    [Tooltip("Metres above the car pivot the camera looks at.")]
    public float CameraLookHeight = 0.8f;

    /// <summary>Follow smoothing rate (1/s).</summary>
    [Tooltip("How quickly the camera direction catches up, in 1/s. Higher = tighter, lower = more lag.")]
    public float CameraDirectionSmoothing = 6f;

    /// <summary>Blend of velocity direction into camera heading (0..1).</summary>
    [Tooltip("0 = camera follows the car's facing only, 1 = follows its velocity direction. Blending stops a drift swinging the view away.")]
    public float CameraVelocityBlend = 0.6f;

    /// <summary>Speed at which the velocity blend is fully applied (m/s).</summary>
    [Tooltip("Speed in m/s at which CameraVelocityBlend applies fully (scaled down below it).")]
    public float CameraBlendFullSpeed = 15f;

    /// <summary>Extra field of view while boosting (degrees).</summary>
    [Tooltip("Degrees added to the camera field of view while boosting.")]
    public float CameraBoostFovKick = 12f;

    /// <summary>Field of view smoothing rate (1/s).</summary>
    [Tooltip("How quickly the field of view moves to its target, in 1/s.")]
    public float CameraFovSmoothing = 6f;
}
