using UnityEngine;

/// <summary>
/// Arcade car handling on a single Rigidbody (Story 001, design/game-brief.md MVP feature 1).
/// Reads NO input device: another component (KeyboardCarInput now, touch controls in Story 007) writes the public input fields.
/// </summary>
[RequireComponent(typeof(Rigidbody))]
public class CarController : MonoBehaviour
{
    /// <summary>Tuning asset holding every handling value.</summary>
    public CarTuning Tuning;

    /// <summary>Steering input, -1 (left) to 1 (right).</summary>
    public float Steer;

    /// <summary>Throttle input, -1 (brake, then reverse) to 1 (accelerate).</summary>
    public float Throttle;

    /// <summary>True while the drift input is held.</summary>
    public bool DriftHeld;

    /// <summary>True while the boost input is held.</summary>
    public bool BoostHeld;

    /// <summary>When true (shift over), all input is ignored and the car brakes to a stop.</summary>
    public bool Locked;

    /// <summary>Horizontal speed in metres per second.</summary>
    public float SpeedMetersPerSecond
    {
        get
        {
            Vector3 v = _rb.linearVelocity;
            return new Vector3(v.x, 0f, v.z).magnitude;
        }
    }

    /// <summary>Boost meter as a 0..1 fraction.</summary>
    public float BoostFraction => _boostMeter / Tuning.BoostMeterMax;

    /// <summary>True while the car is in a drift.</summary>
    public bool IsDrifting => _isDrifting;

    /// <summary>True while boost is actively being spent.</summary>
    public bool IsBoosting => _isBoosting;

    private Rigidbody _rb;
    private float _yaw;
    private float _boostMeter;
    private bool _isDrifting;
    private bool _isBoosting;
    private bool _touchingWall;
    private Vector3 _wallNormal;

    /// <summary>Adds boost meter units (clamped to the meter size). Story 004 calls this for near-misses.</summary>
    /// <param name="amount">Meter units to add (same units as BoostMeterMax).</param>
    public void AddBoost(float amount)
    {
        _boostMeter = Mathf.Clamp(_boostMeter + amount, 0f, Tuning.BoostMeterMax);
    }

    private void Awake()
    {
        _rb = GetComponent<Rigidbody>();
        // All rotation is frozen for the solver: the car turns only through MoveRotation from the tracked yaw,
        // so it cannot flip and wall hits cannot spin it.
        _rb.constraints = RigidbodyConstraints.FreezeRotation;
        _rb.centerOfMass = Vector3.down * Tuning.CenterOfMassDrop;
        _rb.interpolation = RigidbodyInterpolation.Interpolate;
        _rb.collisionDetectionMode = CollisionDetectionMode.ContinuousDynamic;

        // Zero friction so the car never sticks to walls; speed loss is handled by the wall-scrape rule below.
        PhysicsMaterial slippery = new PhysicsMaterial();
        slippery.name = "CarZeroFriction";
        slippery.dynamicFriction = 0f;
        slippery.staticFriction = 0f;
        slippery.bounciness = 0f;
        slippery.frictionCombine = PhysicsMaterialCombine.Minimum;
        slippery.bounceCombine = PhysicsMaterialCombine.Minimum;
        GetComponent<Collider>().sharedMaterial = slippery;

        _yaw = transform.eulerAngles.y;
        _boostMeter = Tuning.BoostMeterMax;
    }

    private void FixedUpdate()
    {
        CarTuning t = Tuning;
        float dt = Time.fixedDeltaTime;
        if (Locked)
        {
            Steer = 0f;
            Throttle = 0f;
            DriftHeld = false;
            BoostHeld = false;
        }
        Vector3 velocity = _rb.linearVelocity;
        Vector3 flat = new Vector3(velocity.x, 0f, velocity.z);
        float speed = flat.magnitude;

        // Forward speed along the facing at the start of the step (used for steering and the drift check).
        Vector3 oldForward = Quaternion.Euler(0f, _yaw, 0f) * Vector3.forward;
        float oldForwardSpeed = Vector3.Dot(flat, oldForward);

        UpdateBoost(dt);
        UpdateDrift(speed, oldForwardSpeed);

        // Steering: turn rate scales with speed (curve) and fades out at low speed; sign flips when reversing.
        float speedFraction = Mathf.Clamp01(Mathf.Abs(oldForwardSpeed) / t.TopSpeed);
        float authority = Mathf.Clamp(oldForwardSpeed / t.SteeringFullAuthoritySpeed, -1f, 1f);
        float rate = t.SteeringRate * t.SteeringBySpeed.Evaluate(speedFraction) * authority;
        if (_isDrifting)
        {
            rate *= t.DriftSteeringBonus;
        }
        _yaw += Mathf.Clamp(Steer, -1f, 1f) * rate * dt;
        Quaternion rotation = Quaternion.Euler(0f, _yaw, 0f);
        _rb.MoveRotation(rotation);

        Vector3 forward = rotation * Vector3.forward;
        Vector3 right = rotation * Vector3.right;
        float forwardSpeed = Vector3.Dot(flat, forward);
        float lateralSpeed = Vector3.Dot(flat, right);

        float forwardTop = _isBoosting ? t.TopSpeed * t.BoostTopSpeedMultiplier : t.TopSpeed;
        float drive = ComputeDriveAcceleration(forwardSpeed, forwardTop, dt);

        // Lateral grip: oppose the sideways velocity. Capped at 1/dt so one step never overshoots zero.
        float grip = _isDrifting ? t.GripDrift : t.GripNormal;
        float lateralAcceleration = Mathf.Min(grip, 1f / dt) * lateralSpeed;
        Vector3 acceleration = forward * drive - right * lateralAcceleration;

        // Drift: turn part of the grip loss into forward push so speed is carried through the corner.
        if (_isDrifting && forwardSpeed > 0f && forwardSpeed < forwardTop)
        {
            acceleration += forward * (Mathf.Abs(lateralAcceleration) * t.DriftSpeedRetention);
        }

        // Wall scrape: only while touching a wall and moving into or along it (never when moving away).
        if (_touchingWall)
        {
            // Tolerance: sliding along a wall gives a dot of about zero, and float noise must not switch the scrape on and off.
            if (speed > 0f && Vector3.Dot(flat / speed, _wallNormal) <= t.WallScrapeAlongTolerance)
            {
                float scrape = Mathf.Min(t.WallScrapeDeceleration, speed / dt);
                acceleration -= (flat / speed) * scrape;
            }
            _touchingWall = false;
        }

        _rb.AddForce(acceleration, ForceMode.Acceleration);
    }

    private void UpdateBoost(float dt)
    {
        CarTuning t = Tuning;
        _isBoosting = BoostHeld && _boostMeter > 0f;
        if (_isBoosting)
        {
            _boostMeter = Mathf.Max(0f, _boostMeter - t.BoostDrainPerSecond * dt);
        }
        else if (!BoostHeld)
        {
            // Refill only while the key is up, so holding Shift on an empty meter does nothing.
            _boostMeter = Mathf.Min(t.BoostMeterMax, _boostMeter + t.BoostRefillPerSecond * dt);
        }
    }

    private void UpdateDrift(float speed, float forwardSpeed)
    {
        CarTuning t = Tuning;
        if (_isDrifting)
        {
            // Stay in the drift while the key is held and the car is still moving; steer may be released.
            _isDrifting = DriftHeld && speed > t.DriftMinSpeed;
        }
        else
        {
            _isDrifting = DriftHeld && Mathf.Abs(Steer) > t.DriftSteerThreshold
                && forwardSpeed > 0f && speed > t.DriftMinSpeed;
        }
    }

    // Signed acceleration along the car's forward axis (m/s^2).
    private float ComputeDriveAcceleration(float forwardSpeed, float forwardTop, float dt)
    {
        CarTuning t = Tuning;
        float throttle = Mathf.Clamp(Throttle, -1f, 1f);
        float a = 0f;

        if (throttle > 0f)
        {
            a = forwardSpeed < -t.StopSpeedThreshold
                ? Mathf.Min(t.BrakingDeceleration * throttle, -forwardSpeed / dt)
                : t.Acceleration * throttle;
        }
        else if (throttle < 0f)
        {
            float amount = -throttle;
            a = forwardSpeed > t.StopSpeedThreshold
                ? -Mathf.Min(t.BrakingDeceleration * amount, forwardSpeed / dt)
                : -t.Acceleration * amount;
        }
        else if (!_isBoosting && forwardSpeed != 0f)
        {
            a = -Mathf.Sign(forwardSpeed) * Mathf.Min(t.CoastDeceleration, Mathf.Abs(forwardSpeed) / dt);
        }

        if (_isBoosting)
        {
            a += t.BoostAcceleration;
        }

        if (a > 0f && forwardSpeed + a * dt > forwardTop)
        {
            a = Mathf.Max(0f, (forwardTop - forwardSpeed) / dt);
        }
        if (a < 0f && forwardSpeed + a * dt < -t.ReverseTopSpeed)
        {
            a = Mathf.Min(0f, (-t.ReverseTopSpeed - forwardSpeed) / dt);
        }
        if (forwardSpeed > forwardTop)
        {
            a = -Mathf.Min(t.OverspeedDeceleration, (forwardSpeed - forwardTop) / dt);
        }
        if (Locked && forwardSpeed != 0f)
        {
            a = -Mathf.Sign(forwardSpeed) * Mathf.Min(t.BrakingDeceleration, Mathf.Abs(forwardSpeed) / dt);
        }
        return a;
    }

    private void OnCollisionEnter(Collision collision)
    {
        RegisterWallContacts(collision);
    }

    private void OnCollisionStay(Collision collision)
    {
        RegisterWallContacts(collision);
    }

    // Remembers the latest non-ground contact; consumed by the next FixedUpdate.
    private void RegisterWallContacts(Collision collision)
    {
        for (int i = 0; i < collision.contactCount; i++)
        {
            Vector3 normal = collision.GetContact(i).normal;
            if (normal.y < Tuning.WallNormalMaxY)
            {
                _wallNormal = new Vector3(normal.x, 0f, normal.z).normalized;
                _touchingWall = true;
            }
        }
    }
}
