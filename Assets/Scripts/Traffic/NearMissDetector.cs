using System;
using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// Rewards passing very close to a traffic car without touching it (Story 004): adds boost and raises an event for the HUD cue and sound.
/// A pass counts when the car leaves the near zone, so one pass gives one reward.
/// </summary>
[RequireComponent(typeof(CarController))]
public class NearMissDetector : MonoBehaviour
{
    /// <summary>Traffic to check against.</summary>
    public TrafficSystem Traffic;

    /// <summary>Gameplay numbers (gap, minimum speed, boost gained).</summary>
    public GameTuning Tuning;

    /// <summary>Raised on each near-miss.</summary>
    public event Action NearMiss;

    private CarController _car;
    private Collider _collider;
    private readonly HashSet<TrafficCar> _inZone = new HashSet<TrafficCar>();
    private readonly HashSet<TrafficCar> _touched = new HashSet<TrafficCar>();
    private readonly List<TrafficCar> _leaving = new List<TrafficCar>();

    private void Awake()
    {
        _car = GetComponent<CarController>();
        _collider = GetComponent<Collider>();
    }

    private void FixedUpdate()
    {
        if (Traffic == null || _car.Locked) return;
        Vector3 position = transform.position;
        bool fastEnough = _car.SpeedMetersPerSecond >= Tuning.NearMissMinSpeed;

        foreach (TrafficCar traffic in Traffic.ActiveCars)
        {
            float gap = Gap(traffic, position);
            if (gap < 0f) continue;
            if (gap <= Tuning.NearMissGap && fastEnough)
            {
                _inZone.Add(traffic);
            }
        }

        _leaving.Clear();
        foreach (TrafficCar traffic in _inZone)
        {
            if (traffic == null || !traffic.isActiveAndEnabled || Gap(traffic, position) > Tuning.NearMissGap * 1.6f)
            {
                _leaving.Add(traffic);
            }
        }
        foreach (TrafficCar traffic in _leaving)
        {
            _inZone.Remove(traffic);
            bool touched = _touched.Remove(traffic);
            if (!touched && traffic != null && traffic.isActiveAndEnabled)
            {
                _car.AddBoost(Tuning.NearMissBoost);
                NearMiss?.Invoke();
            }
        }
    }

    // Approximate surface-to-surface gap between the player and a traffic car (m); negative when unknown.
    private float Gap(TrafficCar traffic, Vector3 playerPosition)
    {
        Collider other = traffic.GetComponent<Collider>();
        if (other == null) return -1f;
        Vector3 onTraffic = other.ClosestPoint(playerPosition);
        Vector3 onPlayer = _collider.ClosestPoint(onTraffic);
        return Vector3.Distance(onTraffic, onPlayer);
    }

    private void OnCollisionEnter(Collision collision)
    {
        TrafficCar traffic = collision.collider.GetComponentInParent<TrafficCar>();
        if (traffic != null)
        {
            _touched.Add(traffic);
            _inZone.Add(traffic);
        }
    }
}
