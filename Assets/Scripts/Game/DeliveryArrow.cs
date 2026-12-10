using UnityEngine;

/// <summary>
/// Holographic amber arrow floating above the car, always pointing at the current drop-off (Story 002).
/// The arrow's visible parts are children built by the city builder.
/// </summary>
public class DeliveryArrow : MonoBehaviour
{
    /// <summary>The shift whose target the arrow points at.</summary>
    public ShiftManager Shift;

    /// <summary>The car the arrow floats above.</summary>
    public Transform Car;

    /// <summary>Height above the car (m).</summary>
    public float Height = 3.4f;

    /// <summary>Bob amplitude (m) and speed (cycles per second). Visual only.</summary>
    public float BobAmplitude = 0.15f;

    /// <summary>Bob cycles per second.</summary>
    public float BobSpeed = 1.2f;

    /// <summary>How quickly the arrow turns to face the target (1/s).</summary>
    public float TurnSmoothing = 10f;

    private Transform _visual;

    private void Awake()
    {
        _visual = transform.childCount > 0 ? transform.GetChild(0) : transform;
    }

    private void LateUpdate()
    {
        DropOffPoint target = Shift.CurrentTarget;
        bool show = Shift.State == ShiftManager.ShiftState.Running && target != null;
        if (_visual.gameObject.activeSelf != show) _visual.gameObject.SetActive(show);
        if (!show) return;

        float bob = Mathf.Sin(Time.time * BobSpeed * 2f * Mathf.PI) * BobAmplitude;
        transform.position = Car.position + Vector3.up * (Height + bob);

        Vector3 toTarget = target.transform.position - Car.position;
        toTarget.y = 0f;
        if (toTarget.sqrMagnitude < 0.01f) return;
        Quaternion goal = Quaternion.LookRotation(toTarget.normalized, Vector3.up);
        transform.rotation = Quaternion.Slerp(transform.rotation, goal, 1f - Mathf.Exp(-TurnSmoothing * Time.deltaTime));
    }
}
