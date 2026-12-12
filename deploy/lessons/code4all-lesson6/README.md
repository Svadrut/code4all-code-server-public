# Lesson 6

## Vocabulary

| Word | Meaning |
| --- | --- |
| condition | An expression evaluated as `True` or `False` |
| comparison operator | A symbol such as `<`, `>=`, or `==` that compares values |
| branch | One possible path through a program |
| if statement | Code that runs when a condition is true |
| boundary value | A value at or next to where behavior changes |
| input | Data the user gives while the program runs |

## Examples

### 1. Choose a branch

```python
days = 8

if days == 0:
    print("On time")
elif days <= 7:
    print("Reminder")
else:
    print("You are late! See the librarian")
```

Test the program with `0`, `7`, and `8`.

### 2. Read text input

```python
name = input("What is your name? ")
print("Hello, " + name + "!")
```

### 3. Convert number input

`input()` returns text. Convert it before doing arithmetic:

```python
age = int(input("How old are you? "))
print("Next year you will be", age + 1)
```

## Individual practice

Build a calculator in which the user provides two numbers and an operation. Convert both numbers with `int()` or `float()`. Test every operation and one input the program should refuse.
