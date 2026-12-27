@dom @nativeVoice
Feature: Native Voice in the existing call panel
  Scenario: Codex manages speech while the caller controls the microphone
    Given this device uses Native Voice
    When I start a native call and mute the microphone
    Then resuming keeps the original native peer
    And spoken output needs no API readback
    And stopping audio silences only the current assistant reply
    And hanging up releases the native microphone

  Scenario: A caller can silence a reply without unmuting the microphone
    Given this device uses Native Voice
    When I start a native call and mute the microphone
    Then I can stop a native reply while staying muted
    And hanging up releases the native microphone
