@dom @voiceMode
Feature: Live call preferences on this device
  Scenario: Only a saved selection changes the active radio
    Given Voice settings default to the OpenAI Realtime API
    When saving my Native Voice selection fails
    Then Voice settings warn me and keep the API radio selected
    When I select Native Voice again
    Then the Native Voice radio and saved preference agree

  Scenario: Unreadable preferences must not start a paid call
    Given this device uses Native Voice
    When I start a call while the voice preference is unreadable
    Then the call pauses before requesting the microphone or connecting
