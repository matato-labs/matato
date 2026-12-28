@behavior @dom @interaction
Feature: Actions

  Scenario: Keeps compact button and link labels accessible without hover or focus tooltips
    When I hover and focus compact sidebar actions
    Then Matato keeps compact button and link labels accessible without hover or focus tooltips
