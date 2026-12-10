using UnityEngine;

/// <summary>
/// Purely visual car behaviour (Story 005): body tilts to the ground and leans in drifts, wheels spin and steer,
/// light trails stretch with speed and boost, underglow pulses while boosting, brake lights brighten when braking.
/// The physics body never rotates except around Y; only the child "Body" tilts.
/// </summary>
[RequireComponent(typeof(CarController))]
public class CarVisuals : MonoBehaviour
{
    /// <summary>Visual body root (tilts and leans).</summary>
    public Transform Body;

    /// <summary>Front wheel pivots (spin and steer).</summary>
    public Transform[] FrontWheels;

    /// <summary>Rear wheel pivots (spin only).</summary>
    public Transform[] RearWheels;

    /// <summary>Light trails behind the car.</summary>
    public TrailRenderer[] Trails;

    /// <summary>Underglow light.</summary>
    public Light Underglow;

    /// <summary>Tail light renderer whose emission brightens when braking.</summary>
    public Renderer TailLights;

    /// <summary>Which of the TailLights renderer's materials is the tail light (-1 = its first/only material).</summary>
    public int TailLightMaterialIndex = -1;

    /// <summary>Wheel radius (m), for spin speed.</summary>
    public float WheelRadius = 0.36f;

    /// <summary>Maximum visual front wheel steer angle (degrees).</summary>
    public float MaxSteerAngle = 28f;

    /// <summary>Body roll at full drift lean (degrees).</summary>
    public float DriftLean = 6f;

    /// <summary>Trail lifetime at rest and at top speed (s).</summary>
    public Vector2 TrailTimeRange = new Vector2(0.05f, 0.22f);

    /// <summary>Trail lifetime while boosting (s).</summary>
    public float TrailBoostTime = 0.65f;

    /// <summary>Tail light emission when cruising and when braking (HDR multiplier).</summary>
    public Vector2 TailLightIntensity = new Vector2(2.5f, 9f);

    private CarController _car;
    private Rigidbody _rb;
    private float _spin;
    private float _baseUnderglow;
    private Material _tailMaterial;
    private Color _tailBaseColor;

    private void Awake()
    {
        _car = GetComponent<CarController>();
        _rb = GetComponent<Rigidbody>();
        if (Underglow != null) _baseUnderglow = Underglow.intensity;
        if (TailLights != null)
        {
            if (TailLightMaterialIndex >= 0)
            {
                Material[] materials = TailLights.materials; // per-object copies, so only this car's light changes
                if (TailLightMaterialIndex < materials.Length) _tailMaterial = materials[TailLightMaterialIndex];
            }
            else
            {
                _tailMaterial = TailLights.material;
            }
            _tailBaseColor = new Color(1f, 0.05f, 0.08f);
        }
    }

    private void LateUpdate()
    {
        float dt = Time.deltaTime;
        float speed = _car.SpeedMetersPerSecond;
        Vector3 v = _rb.linearVelocity;
        float forwardSpeed = Vector3.Dot(new Vector3(v.x, 0f, v.z), transform.forward);
        float topSpeed = _car.Tuning.TopSpeed;

        // Body: align to the ground under the car, plus a lean into drifts.
        Quaternion targetLocal = Quaternion.identity;
        // Starts inside the car's own collider, which a raycast ignores, so it finds the ground or ramp below.
        if (Physics.Raycast(transform.position, Vector3.down, out RaycastHit hit, 2.5f, ~0, QueryTriggerInteraction.Ignore))
        {
            Vector3 localNormal = transform.InverseTransformDirection(hit.normal);
            targetLocal = Quaternion.FromToRotation(Vector3.up, localNormal);
        }
        float lean = _car.IsDrifting ? -_car.Steer * DriftLean : -_car.Steer * DriftLean * 0.35f * Mathf.Clamp01(speed / topSpeed);
        targetLocal *= Quaternion.Euler(0f, 0f, lean);
        if (Body != null)
        {
            Body.localRotation = Quaternion.Slerp(Body.localRotation, targetLocal, 1f - Mathf.Exp(-8f * dt));
        }

        // Wheels.
        _spin = Mathf.Repeat(_spin + forwardSpeed / WheelRadius * Mathf.Rad2Deg * dt, 360f);
        float steerAngle = _car.Steer * MaxSteerAngle;
        foreach (Transform wheel in FrontWheels)
        {
            wheel.localRotation = Quaternion.Euler(_spin, steerAngle, 0f);
        }
        foreach (Transform wheel in RearWheels)
        {
            wheel.localRotation = Quaternion.Euler(_spin, 0f, 0f);
        }

        // Light trails stretch with speed and much more while boosting.
        float speedFraction = Mathf.Clamp01(speed / topSpeed);
        float trailTime = _car.IsBoosting ? TrailBoostTime : Mathf.Lerp(TrailTimeRange.x, TrailTimeRange.y, speedFraction);
        foreach (TrailRenderer trail in Trails)
        {
            trail.time = Mathf.Lerp(trail.time, trailTime, 1f - Mathf.Exp(-6f * dt));
            trail.emitting = speed > 2f;
        }

        // Underglow pulses while boosting.
        if (Underglow != null)
        {
            float pulse = _car.IsBoosting ? 1.8f + Mathf.Sin(Time.time * 30f) * 0.4f : 1f;
            Underglow.intensity = _baseUnderglow * pulse;
        }

        // Brake lights.
        if (_tailMaterial != null)
        {
            bool braking = (_car.Throttle < 0f && forwardSpeed > 0.5f) || _car.Locked;
            float intensity = braking ? TailLightIntensity.y : TailLightIntensity.x;
            _tailMaterial.SetColor("_EmissionColor", _tailBaseColor * intensity);
        }
    }
}
