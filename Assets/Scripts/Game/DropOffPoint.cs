using UnityEngine;

/// <summary>
/// One possible delivery drop-off (Story 002). Its trigger zone tells the ShiftManager when the player's car arrives.
/// The transform sits at ground (or deck) level; the city builder places these only in open drivable space.
/// </summary>
[RequireComponent(typeof(BoxCollider))]
public class DropOffPoint : MonoBehaviour
{
    /// <summary>The shift this drop-off reports to.</summary>
    public ShiftManager Shift;

    private void OnTriggerEnter(Collider other)
    {
        Rigidbody body = other.attachedRigidbody;
        if (body != null && body.GetComponent<CarController>() != null)
        {
            Shift.NotifyArrived(this);
        }
    }
}
