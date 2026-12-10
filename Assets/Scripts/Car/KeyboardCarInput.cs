using UnityEngine;
using UnityEngine.InputSystem;

/// <summary>
/// Keyboard input for the car (Story 001). W/Up accelerate, S/Down brake and reverse, A/D or Left/Right steer,
/// Space drift, Shift boost. Writes the CarController's public input fields; touch controls (Story 007) will write the same ones.
/// </summary>
[RequireComponent(typeof(CarController))]
public class KeyboardCarInput : MonoBehaviour
{
    private CarController _car;

    private void Awake()
    {
        _car = GetComponent<CarController>();
    }

    private void Update()
    {
        Keyboard keyboard = Keyboard.current;
        if (keyboard == null)
        {
            _car.Steer = 0f;
            _car.Throttle = 0f;
            _car.DriftHeld = false;
            _car.BoostHeld = false;
            return;
        }

        float steer = 0f;
        if (keyboard.aKey.isPressed || keyboard.leftArrowKey.isPressed) steer -= 1f;
        if (keyboard.dKey.isPressed || keyboard.rightArrowKey.isPressed) steer += 1f;

        float throttle = 0f;
        if (keyboard.wKey.isPressed || keyboard.upArrowKey.isPressed) throttle += 1f;
        if (keyboard.sKey.isPressed || keyboard.downArrowKey.isPressed) throttle -= 1f;

        _car.Steer = steer;
        _car.Throttle = throttle;
        _car.DriftHeld = keyboard.spaceKey.isPressed;
        _car.BoostHeld = keyboard.leftShiftKey.isPressed || keyboard.rightShiftKey.isPressed;
    }
}
