using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;

/// <summary>
/// Runs one shift (Story 002): the countdown clock, delivery jobs, time bonuses, crash penalties and the shift end.
/// Other systems (HUD, sound, traffic, arrow) read its state and listen to its events.
/// </summary>
public class ShiftManager : MonoBehaviour
{
    /// <summary>Shift states.</summary>
    public enum ShiftState { Running, Over }

    /// <summary>Gameplay numbers.</summary>
    public GameTuning Tuning;

    /// <summary>The player's car.</summary>
    public CarController Car;

    /// <summary>Every possible drop-off point. Placed by the city builder in open road, plaza, alley or deck space.</summary>
    public DropOffPoint[] DropOffs;

    /// <summary>The amber beacon moved to the current drop-off.</summary>
    public Transform Beacon;

    /// <summary>Best score since the game was started (not saved to disk; the brief has no save system).</summary>
    public static int BestThisSession;

    /// <summary>Current state.</summary>
    public ShiftState State { get; private set; } = ShiftState.Running;

    /// <summary>Seconds left on the shift clock.</summary>
    public float TimeLeft { get; private set; }

    /// <summary>Deliveries completed this shift (the score).</summary>
    public int Deliveries { get; private set; }

    /// <summary>The drop-off for the current job, or null.</summary>
    public DropOffPoint CurrentTarget { get; private set; }

    /// <summary>Seconds the current job adds when delivered.</summary>
    public float CurrentJobBonus { get; private set; }

    /// <summary>1-based number of the current job.</summary>
    public int JobNumber => Deliveries + 1;

    /// <summary>Horizontal distance from the car to the current drop-off (m).</summary>
    public float DistanceToTarget
    {
        get
        {
            if (CurrentTarget == null) return 0f;
            Vector3 d = CurrentTarget.transform.position - Car.transform.position;
            d.y = 0f;
            return d.magnitude;
        }
    }

    /// <summary>Raised when a delivery completes; the argument is the seconds added.</summary>
    public event Action<float> DeliveryCompleted;

    /// <summary>Raised when a crash costs time; the argument is the seconds removed.</summary>
    public event Action<float> CrashPenalized;

    /// <summary>Raised when a new job is assigned.</summary>
    public event Action JobAssigned;

    /// <summary>Raised once when the clock runs out.</summary>
    public event Action ShiftEnded;

    private float _lastCrashTime = -100f;
    private DropOffPoint _previousTarget;
    private readonly List<DropOffPoint> _candidates = new List<DropOffPoint>();

    private void Start()
    {
        TimeLeft = Tuning.StartSeconds;
        AssignNextJob();
    }

    private void Update()
    {
        if (State != ShiftState.Running) return;
        TimeLeft -= Time.deltaTime;
        if (TimeLeft <= 0f)
        {
            EndShift();
        }
    }

    /// <summary>Called by a drop-off point when the car enters it. Only the current target counts.</summary>
    /// <param name="point">The drop-off the car entered.</param>
    public void NotifyArrived(DropOffPoint point)
    {
        if (State != ShiftState.Running || point != CurrentTarget) return;
        float bonus = CurrentJobBonus;
        Deliveries++;
        TimeLeft += bonus;
        DeliveryCompleted?.Invoke(bonus);
        AssignNextJob();
    }

    /// <summary>Called by the crash detector on a hard impact. Applies the time penalty unless still in the crash cooldown.</summary>
    /// <returns>True when the crash cost time.</returns>
    public bool RegisterCrash()
    {
        if (State != ShiftState.Running) return false;
        if (Time.time - _lastCrashTime < Tuning.CrashCooldownSeconds) return false;
        _lastCrashTime = Time.time;
        TimeLeft -= Tuning.CrashPenaltySeconds;
        CrashPenalized?.Invoke(Tuning.CrashPenaltySeconds);
        if (TimeLeft <= 0f)
        {
            EndShift();
        }
        return true;
    }

    /// <summary>Starts a fresh shift from the garage by reloading the scene.</summary>
    public void Restart()
    {
        SceneManager.LoadScene(SceneManager.GetActiveScene().name);
    }

    /// <summary>How many jobs past the difficulty start the given job is (0 before it).</summary>
    /// <param name="jobNumber">1-based job number.</param>
    public int DifficultySteps(int jobNumber)
    {
        return Mathf.Max(0, jobNumber - Tuning.DifficultyStartsAtJob + 1);
    }

    private void EndShift()
    {
        TimeLeft = 0f;
        State = ShiftState.Over;
        Car.Locked = true;
        if (Deliveries > BestThisSession) BestThisSession = Deliveries;
        if (Beacon != null) Beacon.gameObject.SetActive(false);
        CurrentTarget = null;
        ShiftEnded?.Invoke();
    }

    private void AssignNextJob()
    {
        GameTuning t = Tuning;
        int steps = DifficultySteps(JobNumber);
        float minDistance = Mathf.Min(t.FirstJobMinDistance + steps * t.DistanceStepPerJob, t.MaxJobMinDistance);
        float maxDistance = Mathf.Max(t.FirstJobMaxDistance, minDistance + t.JobDistanceSpread);
        float generosity = Mathf.Max(t.BonusGenerosityMin, t.BonusGenerosityStart - steps * t.BonusGenerosityStep);

        Vector3 carPosition = Car.transform.position;
        _candidates.Clear();
        DropOffPoint closestToWindow = null;
        float closestWindowError = float.MaxValue;
        foreach (DropOffPoint point in DropOffs)
        {
            if (point == null || point == CurrentTarget || point == _previousTarget) continue;
            float distance = FlatDistance(point.transform.position, carPosition);
            if (distance >= minDistance && distance <= maxDistance)
            {
                _candidates.Add(point);
            }
            float error = distance < minDistance ? minDistance - distance : Mathf.Max(0f, distance - maxDistance);
            if (error < closestWindowError)
            {
                closestWindowError = error;
                closestToWindow = point;
            }
        }

        _previousTarget = CurrentTarget;
        CurrentTarget = _candidates.Count > 0 ? _candidates[UnityEngine.Random.Range(0, _candidates.Count)] : closestToWindow;
        if (CurrentTarget == null) return;

        float jobDistance = FlatDistance(CurrentTarget.transform.position, carPosition);
        CurrentJobBonus = Mathf.Max(t.MinBonusSeconds, jobDistance / t.ExpectedProgressSpeed * generosity);

        if (Beacon != null)
        {
            Beacon.gameObject.SetActive(true);
            Beacon.position = CurrentTarget.transform.position;
        }
        JobAssigned?.Invoke();
    }

    private static float FlatDistance(Vector3 a, Vector3 b)
    {
        a.y = 0f;
        b.y = 0f;
        return Vector3.Distance(a, b);
    }
}
