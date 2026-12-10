using System;
using UnityEngine;

/// <summary>
/// Turns hard impacts on the player's car into crashes (Stories 002 and 004): a time penalty, and a speed cut when a traffic car is hit.
/// Also reports every noticeable impact so the camera can shake and the sound can play.
/// </summary>
[RequireComponent(typeof(CarController))]
public class CrashDetector : MonoBehaviour
{
    /// <summary>The shift to penalize.</summary>
    public ShiftManager Shift;

    /// <summary>Gameplay numbers (crash threshold, speed kept).</summary>
    public GameTuning Tuning;

    /// <summary>Raised on any impact; the argument is the impact strength from 0 (light) to 1 (crash or harder).</summary>
    public event Action<float> Impact;

    private CarController _car;
    private Rigidbody _rb;

    private void Awake()
    {
        _car = GetComponent<CarController>();
        _rb = GetComponent<Rigidbody>();
    }

    private void OnCollisionEnter(Collision collision)
    {
        // Impact speed = how fast we were closing on the thing we hit, measured along wall-like contact normals only (ground does not count).
        float impact = 0f;
        for (int i = 0; i < collision.contactCount; i++)
        {
            Vector3 normal = collision.GetContact(i).normal;
            if (normal.y >= _car.Tuning.WallNormalMaxY) continue;
            impact = Mathf.Max(impact, Mathf.Abs(Vector3.Dot(collision.relativeVelocity, normal)));
        }
        if (impact <= 0f) return;

        float strength = Mathf.Clamp01(impact / Tuning.CrashSpeedThreshold);
        if (impact >= Tuning.CrashSpeedThreshold)
        {
            bool hitTraffic = collision.collider.GetComponentInParent<TrafficCar>() != null;
            if (hitTraffic)
            {
                Vector3 v = _rb.linearVelocity;
                Vector3 flat = new Vector3(v.x, 0f, v.z);
                _rb.AddForce(-flat * (1f - Tuning.TrafficCrashSpeedKept), ForceMode.VelocityChange);
            }
            Shift.RegisterCrash();
        }
        Impact?.Invoke(strength);
    }
}
