using UnityEngine;

/// <summary>
/// Low chase camera behind the car (Story 001). Heading blends the car's facing with its velocity direction so a drift
/// does not swing the view away; FOV widens while boosting. All values come from CarTuning.
/// </summary>
[RequireComponent(typeof(Camera))]
public class ChaseCamera : MonoBehaviour
{
    /// <summary>The car to follow (must have a Rigidbody and a CarController).</summary>
    public Transform Target;

    /// <summary>Tuning asset holding the camera values.</summary>
    public CarTuning Tuning;

    private Camera _camera;
    private Rigidbody _targetBody;
    private CarController _car;
    private Vector3 _smoothDirection;
    private float _baseFov;

    private void Awake()
    {
        _camera = GetComponent<Camera>();
        _baseFov = _camera.fieldOfView;
    }

    private void Start()
    {
        _targetBody = Target.GetComponent<Rigidbody>();
        _car = Target.GetComponent<CarController>();
        _smoothDirection = Flat(Target.forward);
        Place(_smoothDirection);
    }

    private void LateUpdate()
    {
        CarTuning t = Tuning;
        float dt = Time.deltaTime;

        Vector3 facing = Flat(Target.forward);
        Vector3 velocity = _targetBody.linearVelocity;
        velocity.y = 0f;
        float speed = velocity.magnitude;

        // Blend toward the velocity direction, but never while reversing (that would flip the view to the front).
        Vector3 desired = facing;
        if (speed > 0f && Vector3.Dot(velocity, facing) > 0f)
        {
            float weight = t.CameraVelocityBlend * Mathf.Clamp01(speed / t.CameraBlendFullSpeed);
            desired = Vector3.Slerp(facing, velocity / speed, weight);
        }

        _smoothDirection = Vector3.Slerp(_smoothDirection, desired, 1f - Mathf.Exp(-t.CameraDirectionSmoothing * dt));
        Place(_smoothDirection);

        float targetFov = _baseFov + (_car.IsBoosting ? t.CameraBoostFovKick : 0f);
        _camera.fieldOfView = Mathf.Lerp(_camera.fieldOfView, targetFov, 1f - Mathf.Exp(-t.CameraFovSmoothing * dt));
    }

    // Position is exact (no positional lag); only the heading is smoothed.
    private void Place(Vector3 direction)
    {
        CarTuning t = Tuning;
        Vector3 position = Target.position - direction * t.CameraDistance + Vector3.up * t.CameraHeight;
        Vector3 lookAt = Target.position + direction * t.CameraLookAhead + Vector3.up * t.CameraLookHeight;
        transform.SetPositionAndRotation(position, Quaternion.LookRotation(lookAt - position));
    }

    private static Vector3 Flat(Vector3 v)
    {
        v.y = 0f;
        return v.normalized;
    }
}
