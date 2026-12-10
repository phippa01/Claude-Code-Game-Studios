using UnityEngine;

/// <summary>
/// One traffic car (Story 004). Drives its lane along a road segment, then turns or goes straight through the junction on a smooth curve.
/// Kinematic: it pushes the player rather than being pushed. Slows down for anything with a Rigidbody in front of it.
/// </summary>
[RequireComponent(typeof(Rigidbody))]
public class TrafficCar : MonoBehaviour
{
    /// <summary>Distance ahead that the car checks for other cars or the player (m).</summary>
    public float LookAhead = 14f;

    /// <summary>Gap the car keeps to whatever is ahead (m).</summary>
    public float StopGap = 3.5f;

    /// <summary>Speed multiplier through junction turns.</summary>
    public float TurnSpeedFactor = 0.6f;

    /// <summary>How fast speed changes (1/s).</summary>
    public float SpeedResponse = 3f;

    /// <summary>Seconds stuck before the car stops yielding briefly (breaks junction deadlocks).</summary>
    public float StuckTimeout = 3f;

    private TrafficSystem _system;
    private Rigidbody _rb;
    private Vector2Int _fromNode;
    private Vector2Int _direction;
    private Vector2Int _nextDirection;
    private bool _inTurn;
    private float _t;
    private float _segmentLength;
    private Vector3 _p0, _p1, _p2;
    private float _speed;
    private float _stuckTime;
    private float _ignoreObstaclesUntil;

    private void Awake()
    {
        _rb = GetComponent<Rigidbody>();
        _rb.isKinematic = true;
        _rb.interpolation = RigidbodyInterpolation.Interpolate;
    }

    /// <summary>Places the car on a straight segment and starts it driving.</summary>
    /// <param name="system">The traffic system that owns the road grid.</param>
    /// <param name="fromNode">Node the segment starts at.</param>
    /// <param name="direction">Travel direction along the grid.</param>
    /// <param name="progress">0..1 position along the segment.</param>
    public void Begin(TrafficSystem system, Vector2Int fromNode, Vector2Int direction, float progress)
    {
        _system = system;
        _fromNode = fromNode;
        _direction = direction;
        _speed = system.Tuning.TrafficSpeed;
        _stuckTime = 0f;
        SetupStraight();
        _t = progress;
        Vector3 position = Evaluate(_t, out Vector3 tangent);
        transform.SetPositionAndRotation(position, Quaternion.LookRotation(tangent));
        _rb.position = position;
        _rb.rotation = transform.rotation;
    }

    private void FixedUpdate()
    {
        if (_system == null) return;
        float dt = Time.fixedDeltaTime;

        float desired = _system.Tuning.TrafficSpeed * (_inTurn ? TurnSpeedFactor : 1f);
        if (Time.time >= _ignoreObstaclesUntil)
        {
            Vector3 origin = _rb.position + Vector3.up * 0.8f + transform.forward * 2.6f;
            if (SomethingAtNose(origin))
            {
                desired = 0f;
            }
            else if (Physics.SphereCast(origin, 1.0f, transform.forward, out RaycastHit hit, LookAhead, ~0, QueryTriggerInteraction.Ignore)
                && hit.rigidbody != null && hit.rigidbody != _rb)
            {
                desired *= Mathf.Clamp01((hit.distance - StopGap) / (LookAhead - StopGap));
            }
        }

        _speed = Mathf.Lerp(_speed, desired, 1f - Mathf.Exp(-SpeedResponse * dt));
        if (_speed < 0.3f)
        {
            _stuckTime += dt;
            if (_stuckTime > StuckTimeout)
            {
                _ignoreObstaclesUntil = Time.time + 1.5f;
                _stuckTime = 0f;
            }
        }
        else
        {
            _stuckTime = 0f;
        }

        _t += _speed * dt / Mathf.Max(0.01f, _segmentLength);
        while (_t >= 1f)
        {
            _t -= 1f;
            AdvanceSegment();
        }

        Vector3 position = Evaluate(_t, out Vector3 tangent);
        _rb.MovePosition(position);
        if (tangent.sqrMagnitude > 0.0001f)
        {
            _rb.MoveRotation(Quaternion.LookRotation(tangent.normalized));
        }
    }

    private void AdvanceSegment()
    {
        if (_inTurn)
        {
            _fromNode += _direction;
            _direction = _nextDirection;
            SetupStraight();
        }
        else
        {
            Vector2Int arriveNode = _fromNode + _direction;
            _nextDirection = _system.ChooseNextDirection(arriveNode, _direction);
            SetupTurn(arriveNode);
        }
    }

    private void SetupStraight()
    {
        _inTurn = false;
        Vector3 dir = new Vector3(_direction.x, 0f, _direction.y);
        Vector3 lane = TrafficSystem.RightOf(_direction) * _system.LaneOffset;
        _p0 = _system.NodePosition(_fromNode) + dir * _system.IntersectionHalf + lane;
        _p2 = _system.NodePosition(_fromNode + _direction) - dir * _system.IntersectionHalf + lane;
        _p1 = (_p0 + _p2) * 0.5f;
        _segmentLength = Vector3.Distance(_p0, _p2);
    }

    // Quadratic curve from the end of this lane to the start of the next one; the control point is where the two lane lines cross.
    private void SetupTurn(Vector2Int node)
    {
        _inTurn = true;
        Vector3 dirIn = new Vector3(_direction.x, 0f, _direction.y);
        Vector3 dirOut = new Vector3(_nextDirection.x, 0f, _nextDirection.y);
        Vector3 center = _system.NodePosition(node);
        _p0 = center - dirIn * _system.IntersectionHalf + TrafficSystem.RightOf(_direction) * _system.LaneOffset;
        _p2 = center + dirOut * _system.IntersectionHalf + TrafficSystem.RightOf(_nextDirection) * _system.LaneOffset;
        if (Mathf.Abs(Vector3.Dot(dirIn, dirOut)) > 0.5f)
        {
            _p1 = (_p0 + _p2) * 0.5f;
        }
        else
        {
            _p1 = _p0 + dirIn * Vector3.Dot(_p2 - _p0, dirIn);
        }
        _segmentLength = (Vector3.Distance(_p0, _p1) + Vector3.Distance(_p1, _p2) + Vector3.Distance(_p0, _p2)) * 0.5f;
    }

    private Vector3 Evaluate(float t, out Vector3 tangent)
    {
        float u = 1f - t;
        tangent = 2f * u * (_p1 - _p0) + 2f * t * (_p2 - _p1);
        if (tangent.sqrMagnitude < 0.0001f) tangent = new Vector3(_direction.x, 0f, _direction.y);
        return u * u * _p0 + 2f * u * t * _p1 + t * t * _p2;
    }

    private static readonly Collider[] NoseHits = new Collider[8];

    // A sphere cast misses anything already inside its starting sphere, so check that space first:
    // a car (player or traffic) pressed against this car's nose means stop, not push it along.
    private bool SomethingAtNose(Vector3 origin)
    {
        int count = Physics.OverlapSphereNonAlloc(origin, 1.0f, NoseHits, ~0, QueryTriggerInteraction.Ignore);
        for (int i = 0; i < count; i++)
        {
            Rigidbody other = NoseHits[i].attachedRigidbody;
            if (other != null && other != _rb) return true;
        }
        return false;
    }
}
